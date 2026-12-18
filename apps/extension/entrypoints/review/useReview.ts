import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as db from '@/lib/db';
import type { ReviewShot } from '@/lib/db';
import { changeItem, ensurePermission, ItemChange, listItems, readItemFiles, undoItemChange } from '@/lib/fs';
import { appendResult, padId, parseItemDetail, withField, withStatus } from '@/lib/markdown';
import { REVIEW_CHANNEL } from '@/lib/messages';
import { capturedWidthOf, fixPlaceOf, itemUidOf, placeLabel, quotedTextOf, reviewKeyOf } from '@/lib/review';
import { nowStamp } from '@/lib/stamp';
import { ItemSummary } from '@/lib/types';

/** 묶음이 보이는 순서. 문제가 있을 만한 것부터 본다 */
export const GROUPS = ['same', 'check', 'changed'] as const;
export type Group = (typeof GROUPS)[number];

/** 반려 유형. 마지막(기타)만 메모가 꼭 있어야 한다 */
export const REJECT_TYPES = ['그대로임', '다르게 바뀜', '다른 곳이 깨짐', '기타'] as const;
export type RejectType = (typeof REJECT_TYPES)[number];
export const needsNote = (type: RejectType) => type === '기타';

const NOT_SHOT = '수정 후 화면을 아직 찍지 않았습니다.';
const REJECT_HEADING = '### 반려';

export interface Verdict {
  ok: boolean;
  type?: RejectType;
  note?: string;
}

export interface ReviewItem {
  id: number;
  summary: ItemSummary;
  group: Group;
  /** check 전용: 자동으로 비교하지 못한 이유 */
  reason?: string;
  url?: string;
  before?: string;
  after?: string;
  beforeWidth?: number;
  afterWidth?: number;
  /** 텍스트 항목의 전후 글자. after 는 못 찾았으면 없다 */
  phrase?: { before: string; after?: string };
  /** 처리 기록의 수정 위치(브랜치 · 워크트리) */
  place?: string;
  /** 담은 주소와 다른 주소(고친 코드를 띄운 서버)에서 찍었으면 그 origin */
  at?: string;
  /** 담은 자료(md 본문). 비교할 화면이 없을 때 보여 준다 */
  material: string;
  /** 처리 기록 전문과, 마지막 반려 뒤에 적힌 부분 */
  record: string[];
  latest: string[];
  /** 화면에 보여 준 md 전문. 판정할 때 파일이 그대로인지 확인한다 */
  text: string;
  signature: string;
}

const groupOf = (shot: ReviewShot | undefined): Group => shot?.state ?? 'check';
/** 결과 묶음 안에서는 같은 수정 위치끼리 모은다 */
const inOrder = (a: ReviewItem, b: ReviewItem) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || (a.place ?? '').localeCompare(b.place ?? '') || a.id - b.id;

function recordLines(markdown: string | undefined): string[] {
  return (markdown ?? '').split(/\r?\n/).slice(1).map((line) => line.trim()).filter(Boolean);
}
/** 반려된 적이 있으면 그 뒤에 새로 적힌 기록만. 새로 적힌 것이 없으면 전부 */
function latestOf(lines: string[]): string[] {
  const at = lines.findLastIndex((line) => line.startsWith(REJECT_HEADING));
  const after = lines.slice(at + 1).filter((line) => !/^- 반려 (유형|메모):/.test(line));
  return (after.length ? after : lines).filter((line) => !line.startsWith('#'));
}

/** 판정하면 그림 파일이 옮겨져 File 로 만든 주소가 끊기므로, 내용을 메모리에 복사해 둔다 */
const pictureUrl = async (file: Blob) => URL.createObjectURL(new Blob([await file.arrayBuffer()], { type: 'image/png' }));

async function loadItem(root: FileSystemDirectoryHandle, summary: ItemSummary, shots: db.ReviewShots, known: ReviewItem | undefined): Promise<ReviewItem | null> {
  const files = await readItemFiles(root, summary.id);
  const detail = files && parseItemDetail(files.text, summary.fileName, false, '', '');
  if (!files || !detail) return null;
  // 지난 회차에 찍은 화면이면 쓰지 않는다
  const found = shots[summary.id];
  const shot = found?.key === reviewKeyOf(files.text) ? found : undefined;
  const after = shot ? files.after : null;
  const signature = JSON.stringify([files.text, shot, [files.before, after].map((f) => f && [f.size, (f as File).lastModified])]);
  if (known?.signature === signature) return known;
  const quote = quotedTextOf(files.text);
  const record = recordLines(detail.resultMarkdown);
  return {
    id: summary.id,
    summary,
    group: groupOf(shot),
    reason: shot ? shot.reason : NOT_SHOT,
    url: detail.url,
    before: files.before ? await pictureUrl(files.before) : undefined,
    after: after ? await pictureUrl(after) : undefined,
    beforeWidth: capturedWidthOf(files.text),
    afterWidth: shot?.width,
    phrase: quote ? { before: quote, after: shot?.text } : undefined,
    place: shot?.place ?? (fixPlaceOf(files.text) ? placeLabel(fixPlaceOf(files.text)!) : undefined),
    at: shot?.at,
    material: detail.evidenceMarkdown,
    record,
    latest: latestOf(record),
    text: files.text,
    signature,
  };
}

const release = (item: ReviewItem) => [item.before, item.after].forEach((url) => url && URL.revokeObjectURL(url));

/** 반려 이유를 처리 기록에 남기고, 다시 처리할 항목으로 돌린다 */
function rejectedText(text: string, type: RejectType, note: string): string {
  const block = [`${REJECT_HEADING} ${nowStamp()}`, '', `- 반려 유형: ${type}`, ...(note ? [`- 반려 메모: ${note}`] : [])].join('\n');
  return appendResult(withField(withStatus(text, '대기'), 'sent'), block);
}

/** 검수 탭: 검수 대기 항목을 읽고, 승인·반려·되돌리기를 파일에 쓴다 */
export function useReview(origin: string) {
  const [state, setState] = useState<'loading' | 'no-folder' | 'locked' | 'ready' | 'error'>('loading');
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [verdicts, setVerdicts] = useState<ReadonlyMap<number, Verdict>>(new Map());
  const [current, setCurrent] = useState<number | null>(null);
  const [message, setMessage] = useState<{ text: string; warn: boolean }>({ text: '', warn: false });
  const [history, setHistory] = useState<{ at: number; changes: ItemChange[] }[]>([]);
  const [busy, setBusy] = useState(false);
  const root = useRef<FileSystemDirectoryHandle | null>(null);
  const latest = useRef({ items, verdicts });
  latest.current = { items, verdicts };
  const channel = useRef<BroadcastChannel | null>(null);
  /** 판정할 때마다 올린다. 읽는 사이에 판정했으면 읽은 것을 버린다 */
  const revision = useRef(0);
  const working = useRef(false);

  const say = useCallback((text: string, warn = false) => setMessage({ text, warn }), []);

  const load = useCallback(async () => {
    const folder = (root.current ??= (await db.getHandle(origin)) ?? null);
    if (!folder) return setState('no-folder');
    if (!(await ensurePermission(folder, false))) return setState('locked');
    const started = revision.current;
    try {
      const shots = await db.getReviewShots(origin);
      const waiting = (await listItems(folder)).filter((s) => !s.archived && s.status === '완료');
      const before = latest.current;
      const known = new Map(before.items.map((item) => [item.id, item]));
      const read = (await Promise.all(waiting.map((s) => loadItem(folder, s, shots, known.get(s.id))))).filter((item) => item !== null);
      if (working.current || revision.current !== started) return;
      // 이미 판정한 항목은 남겨 둔다. 다시 처리되어 돌아온 항목은 새 항목으로 본다
      const ids = new Set(read.map((item) => item.id));
      const judged = before.items.filter((item) => before.verdicts.has(item.id) && !ids.has(item.id));
      const next = [...read, ...judged].sort(inOrder);
      before.items.filter((item) => !next.includes(item)).forEach(release);
      const kept = new Map([...before.verdicts].filter(([id]) => !ids.has(id)));
      setItems(next);
      setVerdicts(kept);
      setCurrent((id) => (next.some((item) => item.id === id) ? id : (next.find((item) => !kept.has(item.id))?.id ?? null)));
      setState('ready');
    } catch (e) {
      setState((s) => (s === 'ready' ? s : 'error'));
      say(`검수할 항목을 읽지 못했습니다: ${String(e)}`, true);
    }
  }, [origin, say]);

  useEffect(() => {
    load();
    const bus = (channel.current = new BroadcastChannel(REVIEW_CHANNEL));
    bus.onmessage = () => load();
    window.addEventListener('focus', load);
    return () => {
      bus.close();
      window.removeEventListener('focus', load);
    };
  }, [load]);

  const unlock = useCallback(async () => {
    if (root.current && (await ensurePermission(root.current, true))) await load();
  }, [load]);

  /** 파일을 쓰는 동안 다른 판정을 받지 않는다 */
  const exclusive = useCallback(async (task: (folder: FileSystemDirectoryHandle) => Promise<void>) => {
    if (working.current || !root.current) return;
    working.current = true;
    setBusy(true);
    try {
      await task(root.current);
    } finally {
      revision.current++;
      working.current = false;
      setBusy(false);
      channel.current?.postMessage({ origin });
    }
  }, [origin]);

  const judge = useCallback(
    (targets: ReviewItem[], verdict: Verdict) =>
      exclusive(async (folder) => {
        const changes: ItemChange[] = [];
        const failed: string[] = [];
        for (const item of targets) {
          const next = verdict.ok ? withField(item.text, 'reviewed', nowStamp()) : rejectedText(item.text, verdict.type!, verdict.note ?? '');
          try {
            changes.push(await changeItem(folder, item.id, item.text, next, verdict.ok));
          } catch (e) {
            failed.push(targets.length === 1 && e instanceof Error ? e.message : `#${padId(item.id)}`);
            continue;
          }
          // 판정은 이미 파일에 남았으므로, 이 브라우저의 사본을 못 고쳐도 판정을 무르지 않는다
          if (!verdict.ok) await clearSent(folder, item).catch((e) => console.warn('[PinProof] 넘김 시각 정리 실패', e));
        }
        const judged = new Map(latest.current.verdicts);
        changes.forEach((change) => judged.set(change.id, verdict));
        const at = latest.current.items.findIndex((item) => item.id === targets[0].id);
        const order = latest.current.items;
        if (changes.length) {
          setVerdicts(judged);
          setHistory((h) => [...h, { at: current ?? targets[0].id, changes }]);
          setCurrent((id) => {
            if (id !== null && !judged.has(id)) return id;
            const from = targets.length > 1 ? 0 : at + 1;
            return [...order.slice(from), ...order.slice(0, from)].find((item) => !judged.has(item.id))?.id ?? null;
          });
        }
        const done = changes.length === 1 ? `#${padId(changes[0].id)} 항목을` : `${changes.length}건을`;
        if (!failed.length) say(`${done} ${verdict.ok ? '승인' : '반려'}했습니다.`);
        else if (targets.length === 1) say(`${failed[0]} 최신 내용을 다시 읽었으니 확인한 뒤 판정해 주세요.`, true);
        else say(`${changes.length}건을 승인했고 ${failed.join(', ')} 항목은 파일이 바뀌어 남겨 두었습니다.`, true);
        if (failed.length) setTimeout(load);
      }),
    [current, exclusive, load, say],
  );

  const undo = useCallback(
    () =>
      exclusive(async (folder) => {
        const last = history.at(-1);
        if (!last) return;
        const judged = new Map(latest.current.verdicts);
        const failed: string[] = [];
        for (const change of last.changes.toReversed()) {
          try {
            await undoItemChange(folder, change);
            judged.delete(change.id);
          } catch {
            failed.push(`#${padId(change.id)}`);
          }
        }
        setVerdicts(judged);
        setHistory((h) => h.slice(0, -1));
        setCurrent(last.at);
        const count = last.changes.length - failed.length;
        if (failed.length) say(`${failed.join(', ')} 항목은 판정한 뒤 파일이 바뀌어 되돌리지 않았습니다.`, true);
        else say(last.changes.length === 1 ? `#${padId(last.changes[0].id)} 판정을 되돌렸습니다.` : `${count}건의 판정을 되돌렸습니다.`);
      }),
    [exclusive, history, say],
  );

  const waiting = useMemo(() => items.filter((item) => !verdicts.has(item.id)), [items, verdicts]);
  /** 한꺼번에 승인할 수 있는 항목: 바뀐 것이 확인된 것만 */
  const sweepable = useMemo(() => waiting.filter((item) => item.group === 'changed'), [waiting]);
  const item = items.find((i) => i.id === current) ?? null;

  return {
    state, items, verdicts, waiting, sweepable, item, message, busy,
    canUndo: history.length > 0,
    select: setCurrent,
    unlock,
    approve: () => { if (item && !verdicts.has(item.id)) void judge([item], { ok: true }); },
    reject: (type: RejectType, note: string) => { if (item && !verdicts.has(item.id)) void judge([item], { ok: false, type, note: note.replace(/\s+/g, ' ').trim() }); },
    approveAll: () => { if (sweepable.length) void judge(sweepable, { ok: true }); },
    undo: () => void undo(),
  };
}

export type Review = ReturnType<typeof useReview>;

/** 편집용 원본과 저장 대기에서도 넘김 시각을 지운다. 남아 있으면 다음 저장 때 되살아난다 */
async function clearSent(folder: FileSystemDirectoryHandle, item: ReviewItem): Promise<void> {
  await db.dropPendingSent(folder, item.id);
  const app = item.summary.app;
  const model = app && (await db.getItemModel(app, item.id));
  if (model && model.evidence.uid === itemUidOf(item.text)) await db.setItemModel(app, { ...model, status: '대기', sent: undefined });
}

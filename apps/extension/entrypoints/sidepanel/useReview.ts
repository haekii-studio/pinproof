import { BRAND, pickedSelectors } from '@pinproof/shared';
import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import * as db from '@/lib/db';
import {
  changeItem,
  ItemChange,
  readItemFiles,
  undoItemChange,
} from '@/lib/fs';
import { padId, parseItemDetail, recordLines } from '@/lib/markdown';
import {
  approvedText,
  causeOf,
  fixPlaceOf,
  itemUidOf,
  latestOf,
  placeLabel,
  quotedTextOf,
  rejectedText,
  RejectType,
  SentRule,
  sentRulesOf,
} from '@/lib/review';
import {
  compareStyles,
  MeasuredStyle,
  SavedElement,
  savedStylesOf,
  StyleComparison,
} from '@/lib/styleDiff';
import { ItemSummary } from '@/lib/types';

/** 패널에서 검수하는 항목 하나: 담을 때 찍은 화면과, 그 화면으로 가는 데 필요한 것 */
export interface ReviewDetail {
  id: number;
  summary: ItemSummary;
  url?: string;
  /** 고른 순서대로. 영역 · 붙여넣기는 비어 있다 */
  selectors: string[];
  uid: string;
  /** 담을 때 찍은 화면(메모리에 복사한 주소). 판정하면 그림 파일이 옮겨져도 보이게 */
  before?: string;
  /** 텍스트 항목의 담은 글자 */
  quote?: string;
  /** 처리 기록의 수정 위치(브랜치 · 워크트리) */
  place?: string;
  /** 고른 요소마다 담을 때의 스타일. 영역 · 예전 항목은 비어 있다 */
  styles: SavedElement[];
  /** 마지막 반려 뒤에 적힌 처리 기록 */
  latest: string[];
  /** 읽은 md 전문. 판정할 때 그 사이 파일이 바뀌었는지 본다 */
  text: string;
}

export interface ReviewTarget {
  url: string;
  selectors: string[];
  uid: string;
  /** 그 화면이 다 떠서 요소를 반짝일 때 부른다 */
  arrived?: () => void;
}

interface Options {
  folder: RefObject<FileSystemDirectoryHandle | null>;
  /** 검수 대기 항목(완료로 바뀌었고 아직 보관하지 않은 것) */
  waiting: ItemSummary[];
  say: (text: string, kind?: 'ok' | 'warn') => void;
  /** 판정한 뒤 목록을 다시 읽는다 */
  reload: () => Promise<void>;
  /** 앱 탭을 그 화면으로 옮겨(같은 주소면 새로 읽어) 요소를 반짝인다 */
  open: (target: ReviewTarget) => Promise<void>;
  /** 앱 탭에서 그 요소의 지금 스타일을 읽는다. 찾지 못했으면 null */
  measure: (selector: string, tag?: string) => Promise<MeasuredStyle | null>;
  /** 연결한 서버로 판정을 보내고 사건 id 를 돌려준다. 보내지 않았으면 null */
  recordVerdict: (
    uid: string,
    record: { cause?: string; rules?: SentRule[] },
    rejected?: { type: RejectType; memo?: string },
  ) => string | null;
  /** 보낸 판정을 되돌렸다고 서버에 알린다 */
  recordUndone: (verdict: { id: string; uid: string }) => void;
}

/** 되돌릴 판정: 파일 변경과, 서버로 보냈으면 그 사건 */
interface Judged {
  change: ItemChange;
  sent: { id: string; uid: string } | null;
}

const pictureUrl = async (file: Blob) =>
  URL.createObjectURL(
    new Blob([await file.arrayBuffer()], { type: file.type || 'image/png' }),
  );

async function readDetail(
  folder: FileSystemDirectoryHandle,
  summary: ItemSummary,
): Promise<ReviewDetail | null> {
  const files = await readItemFiles(folder, summary.id);
  const detail =
    files && parseItemDetail(files.text, summary.fileName, false, '', '');
  if (!files || !detail) return null;
  const place = fixPlaceOf(files.text);
  return {
    id: summary.id,
    summary,
    url: detail.url,
    selectors: pickedSelectors(files.text),
    uid: itemUidOf(files.text),
    before: files.before ? await pictureUrl(files.before) : undefined,
    quote: quotedTextOf(files.text),
    styles: savedStylesOf(files.text),
    place: place ? placeLabel(place) : undefined,
    // 수정 위치는 따로 보이므로 기록 줄에서는 뺀다
    latest: latestOf(recordLines(files.text)).filter(
      (line) => !line.startsWith('- 수정 위치:'),
    ),
    text: files.text,
  };
}

/**
 * 사이드 패널의 검수: 고른 항목의 담을 때 화면을 보여 주고, 앱 탭을 그 화면으로 옮겨 사람이 직접 전후를 본 뒤 승인 · 반려한다.
 * 승인하면 보관함으로 옮기고, 반려하면 이유를 처리 기록에 남겨 대기로 돌린다. 마지막 판정은 되돌릴 수 있다
 */
export function useReview({
  folder,
  waiting,
  say,
  reload,
  open,
  measure,
  recordVerdict,
  recordUndone,
}: Options) {
  const [picked, setPicked] = useState<number | null>(null);
  const [detail, setDetail] = useState<ReviewDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<Judged[]>([]);
  /** 판정이 파일 내용이 달라 실패하면 올려, 목록이 같아도 고른 항목을 다시 읽게 한다 */
  const [stale, setStale] = useState(0);
  const shown = useRef<ReviewDetail | null>(null);
  /** 담을 때와 지금의 스타일 비교. of 는 비교한 항목 내용이라, 다른 항목을 고르거나 파일이 바뀌면 보이지 않는다 */
  const [comparison, setComparison] = useState<{
    of: ReviewDetail;
    result: StyleComparison;
  } | null>(null);

  // 고른 항목이 목록에서 빠지면(판정함 · 에이전트가 다시 바꿈) 첫 항목으로
  const current = waiting.find((s) => s.id === picked) ?? waiting[0] ?? null;
  const key = current && JSON.stringify(current);

  useEffect(() => {
    const root = folder.current;
    if (!current || !root) {
      setDetail(null);
      return;
    }
    let live = true;
    readDetail(root, current)
      .then((next) => {
        if (!live) {
          if (next?.before) URL.revokeObjectURL(next.before);
          return;
        }
        setDetail(next);
      })
      .catch(() => live && setDetail(null));
    return () => {
      live = false;
    };
    // key 가 같으면 같은 항목 같은 내용이다. 목록을 주기적으로 다시 읽어도 그림을 다시 만들지 않는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, folder, stale]);

  useEffect(() => {
    const old = shown.current;
    if (old?.before && old.before !== detail?.before)
      URL.revokeObjectURL(old.before);
    shown.current = detail;
  }, [detail]);
  useEffect(
    () => () =>
      void (shown.current?.before && URL.revokeObjectURL(shown.current.before)),
    [],
  );

  const openPage = useCallback(() => {
    const item = detail;
    if (!item?.url) return;
    const { url, selectors, uid, styles } = item;
    setComparison(null);
    const arrived = styles.length
      ? async () => {
          // 기다리는 사이 다시 이동했으면 뒤의 결과만 남긴다
          const mine = {
            of: item,
            result: { state: 'reading' } as StyleComparison,
          };
          setComparison(mine);
          const now = await Promise.all(
            styles.map((s) => measure(s.selector, s.tag)),
          );
          setComparison((cur) =>
            cur === mine
              ? { of: item, result: compareStyles(styles, now) }
              : cur,
          );
        }
      : undefined;
    void open({ url, selectors, uid, arrived });
  }, [detail, open, measure]);

  const judge = useCallback(
    async (ok: boolean, type?: RejectType, note = '') => {
      const root = folder.current;
      const item = detail;
      if (!root || !item || busy) return false;
      setBusy(true);
      try {
        const memo = note.replace(/\s+/g, ' ').trim();
        const next = ok
          ? approvedText(item.text)
          : rejectedText(item.text, type!, memo);
        const change = await changeItem(root, item.id, item.text, next, ok);
        if (!ok)
          await clearSent(root, item).catch((e) =>
            console.warn(`[${BRAND}] 넘김 시각 정리 실패`, e),
          );
        const id = recordVerdict(
          item.uid,
          { cause: causeOf(item.text), rules: sentRulesOf(item.text) },
          ok ? undefined : { type: type!, memo },
        );
        setHistory((h) => [
          ...h,
          { change, sent: id ? { id, uid: item.uid } : null },
        ]);
        say(
          `#${padId(item.id)} 항목을 ${ok ? '승인해 보관함으로 옮겼습니다' : '반려해 대기로 돌렸습니다'}.`,
        );
        return true;
      } catch {
        say(
          `#${padId(item.id)} 파일이 그 사이 바뀌었습니다. 다시 읽었으니 확인한 뒤 판정해 주세요.`,
          'warn',
        );
        setStale((n) => n + 1);
        return false;
      } finally {
        await reload();
        setBusy(false);
      }
    },
    [folder, detail, busy, say, reload, recordVerdict],
  );

  const undo = useCallback(async () => {
    const root = folder.current;
    const judged = history.at(-1);
    if (!root || !judged || busy) return;
    const last = judged.change;
    setBusy(true);
    try {
      await undoItemChange(root, last);
      if (judged.sent) recordUndone(judged.sent);
      setHistory((h) => h.slice(0, -1));
      setPicked(last.id);
      say(`#${padId(last.id)} 판정을 되돌렸습니다.`);
    } catch {
      setHistory((h) => h.slice(0, -1));
      say(
        `#${padId(last.id)} 항목은 판정한 뒤 파일이 바뀌어 되돌리지 않았습니다.`,
        'warn',
      );
    } finally {
      await reload();
      setBusy(false);
    }
  }, [folder, history, busy, say, reload, recordUndone]);

  return {
    waiting,
    current: current?.id ?? null,
    detail: detail && detail.id === current?.id ? detail : null,
    busy,
    select: setPicked,
    open: openPage,
    comparison:
      comparison && comparison.of === detail ? comparison.result : null,
    approve: () => judge(true),
    reject: (type: RejectType, note: string) => judge(false, type, note),
    /** 되돌릴 판정. 판정한 항목 번호 */
    undoable: history.at(-1)?.change.id ?? null,
    undo: () => void undo(),
  };
}

export type Review = ReturnType<typeof useReview>;

/** 편집용 원본과 저장 대기에서도 넘김 시각을 지운다. 남아 있으면 다음 저장 때 되살아난다 */
async function clearSent(
  folder: FileSystemDirectoryHandle,
  item: ReviewDetail,
): Promise<void> {
  await db.dropPendingSent(folder, item.id);
  const app = item.summary.app;
  const model = app && (await db.getItemModel(app, item.id));
  if (model && model.evidence.uid === item.uid)
    await db.setItemModel(app, { ...model, status: '대기', sent: undefined });
}

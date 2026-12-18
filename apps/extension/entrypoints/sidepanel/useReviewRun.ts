import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { compareImages } from '@/lib/compare';
import { ALL_URLS } from '@/lib/connect';
import * as db from '@/lib/db';
import type { ReviewShot, ReviewShots } from '@/lib/db';
import { ensureProjectId, listItems, readGitPlace, readItemFiles, writeAfterShot } from '@/lib/fs';
import { callRunnerHost } from '@/lib/runnerHost';
import { HIDDEN_TAB, PingReply, RecapturedShot, RecaptureResult, RecaptureTarget, REVIEW_CHANNEL, REVIEW_PORT, ReviewPortMessage, ToContent } from '@/lib/messages';
import { padId, pagePath } from '@/lib/markdown';
import { capturedWidthOf, fixElsewhere, fixPlaceOf, recaptureTargetOf, reviewKeyOf, shotOrigin, withOrigin } from '@/lib/review';
import { ItemSummary, WorktreeServers } from '@/lib/types';

/** Chrome 은 화면을 1초에 두 번까지만 찍게 한다 */
const CAPTURE_GAP_MS = 600;
const OPEN_TIMEOUT_MS = 15000;
/** 요소를 기다리고(8초) 화면이 멈추기를 기다리는(8초) 시간보다 길게 */
const RECAPTURE_TIMEOUT_MS = 25000;
/** 포트가 조용하면 Chrome 이 background 를 끈다 */
const KEEP_ALIVE_MS = 10000;

/** 화소 값 차이를 같은 것으로 볼 폭(0~255) */
const SAME_TOLERANCE = 12;
/** 다른 화소가 이 개수 이하면 "변화 없음" */
const SAME_PIXELS = 4;

const FAIL_REASON = {
  moved: '담은 화면과 다른 화면이 열렸습니다.',
  missing: '같은 요소를 찾지 못했습니다.',
  place: '담을 때와 같은 자리를 찾지 못했습니다.',
  open: '화면이 15초 안에 열리지 않았습니다.',
  silent: '화면이 응답하지 않았습니다.',
} as const;

/** 실행 전체를 멈춰야 하는 이유. 메시지를 그대로 알린다 */
class Halt extends Error {}
const NO_PERMISSION = '이 탭을 찍을 권한이 없습니다. 툴바의 PinProof 아이콘(Alt+Shift+B)을 한 번 누른 뒤 이어서 찍어주세요.';
const LEFT_TAB = '앱 탭이 보이지 않아 촬영을 멈췄습니다. 앱 탭으로 돌아와 이어서 찍어주세요.';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hostOf = (origin: string) => origin.replace(/^https?:\/\//, '');

/** 러너에게 워크트리마다 켜진 개발 서버를 묻는다. 러너가 없거나 답이 없으면 null(담은 주소에서 찍는다) */
async function askServers(root: FileSystemDirectoryHandle): Promise<WorktreeServers[] | null> {
  const reply = await Promise.race([callRunnerHost({ type: 'servers', projectId: await ensureProjectId(root) }), sleep(8000).then(() => null)]);
  return reply?.ok && reply.worktrees?.length ? reply.worktrees : null;
}
const send = <T,>(tabId: number, msg: ToContent): Promise<T | null> => chrome.tabs.sendMessage(tabId, msg).catch(() => null);
const noHash = (url: string) => url.split('#')[0];

function haltFor(error: string): Halt | null {
  if (error.includes(HIDDEN_TAB)) return new Halt(LEFT_TAB);
  if (/activeTab|all_urls|permission/i.test(error)) return new Halt(NO_PERMISSION);
  return null;
}

/** 탭에서 주소를 새로 연다. 이미 그 주소여도 고친 코드가 보이도록 문서를 다시 읽는다 */
async function openPage(tabId: number, url: string): Promise<boolean> {
  const before = await send<PingReply>(tabId, { type: 'bn:ping' });
  const current = (await chrome.tabs.get(tabId)).url ?? '';
  if (current !== url) await chrome.tabs.update(tabId, { url });
  if (noHash(current) === noHash(url)) {
    // 해시만 다르면 문서를 새로 읽지 않으므로, 주소가 바뀐 뒤에 새로고침한다
    for (let i = 0; i < 20 && (await chrome.tabs.get(tabId)).url !== url; i++) await sleep(50);
    await chrome.tabs.reload(tabId);
  }
  const until = Date.now() + OPEN_TIMEOUT_MS;
  while (Date.now() < until) {
    const now = await send<PingReply>(tabId, { type: 'bn:ping' });
    if (now?.ready && now.page !== before?.page) return true;
    await sleep(150);
  }
  return false;
}

/** 다시 찍은 화면이 수정 전과 같은지 가린다. 조건이 달라 믿을 수 없으면 "바뀜"이 아니라 직접 확인으로 둔다 */
async function judge(text: string, before: Blob, shot: RecapturedShot, target: RecaptureTarget): Promise<ReviewShot> {
  const key = reviewKeyOf(text);
  const base = { key, width: shot.viewportWidth, text: shot.text };
  const check = (reason: string): ReviewShot => ({ ...base, state: 'check', reason });
  const { whole: difference, target: inside } = await compareImages(before, await (await fetch(shot.dataUrl)).blob(), SAME_TOLERANCE, shot.inner);
  if (target.quote && shot.text === undefined) return check('담은 글자를 찾지 못해 글자가 있던 요소를 찍었습니다.');
  if (shot.doubtful) return check('담은 요소와 글자가 달라 같은 요소인지 확실하지 않습니다.');
  if (typeof difference === 'number' && difference <= SAME_PIXELS) return { ...base, state: 'same' };
  if (!shot.settled) return check('화면이 계속 바뀌어 다 그려지기 전에 찍었을 수 있습니다.');
  const width = capturedWidthOf(text);
  if (width !== undefined && width !== shot.viewportWidth) return check('담을 때와 창 폭이 달라 자동으로 비교하지 못했습니다.');
  if (difference === 'scale') return check('담은 자리의 크기나 화면 배율이 달라져 자동으로 비교하지 못했습니다.');
  if (difference === 'size' && !shot.aligned) return check('담을 때와 화면 안 위치가 달라 자동으로 비교하지 못했습니다.');
  if (typeof inside === 'number' && inside <= SAME_PIXELS) return check('담은 자리는 그대로이고 바로 옆만 바뀌었습니다.');
  // 이 기능이 없던 때 담은 글자에는 선택 강조색이 찍혀 있어, 글자가 그대로면 바뀐 것인지 알 수 없다
  if (target.quote && target.viewTop === undefined && shot.text === target.quote.exact.replace(/\s+/g, ' ').trim()) {
    return check('글자는 그대로이고, 다른 모양이 바뀌었는지는 자동으로 알 수 없습니다.');
  }
  return { ...base, state: 'changed' };
}

export interface ReviewProgress {
  /** 찍는 차례대로 */
  ids: number[];
  done: number;
  /** 지금 찍는 페이지 */
  page: string;
  stopping: boolean;
  /** 다른 주소로 옮겨 찍기 권한을 기다리는 중이면 그 주소 */
  waiting?: string;
}

interface Args {
  tabId: number | null;
  tabUrl: string;
  origin: string | null;
  folder: RefObject<FileSystemDirectoryHandle | null>;
  /** 검수 대기 항목 */
  waiting: ItemSummary[];
  say: (text: string, kind?: 'ok' | 'warn') => void;
}

/** 검수 시작: 검수 대기 항목의 자리를 앱 탭에서 차례로 다시 찍고 검수 탭을 연다 */
export function useReviewRun({ tabId, tabUrl, origin, folder, waiting, say }: Args) {
  const [progress, setProgress] = useState<ReviewProgress | null>(null);
  /** 검수 대기 항목 가운데 이번 처리 회차의 화면을 이미 찍은 개수 */
  const [shotCount, setShotCount] = useState(0);
  const stopped = useRef(false);
  const running = useRef(false);

  const countShots = useCallback(async () => {
    const root = folder.current;
    if (!root || !origin) return 0;
    const shots = await db.getReviewShots(origin);
    const fresh = await Promise.all(
      waiting.map(async ({ id }) => {
        const text = shots[id] && (await readItemFiles(root, id))?.text;
        return !!text && shots[id].key === reviewKeyOf(text);
      }),
    );
    return fresh.filter(Boolean).length;
  }, [folder, origin, waiting]);
  useEffect(() => {
    let current = true;
    if (!progress) countShots().then((n) => current && setShotCount(n), () => {});
    return () => { current = false; };
  }, [countShots, progress]);

  const openReview = useCallback(async (app = origin) => {
    if (!app) return;
    const page = chrome.runtime.getURL('/review.html' as never);
    const query = `?origin=${encodeURIComponent(app)}`;
    const channel = new BroadcastChannel(REVIEW_CHANNEL);
    channel.postMessage({ origin: app });
    channel.close();
    const open = (await chrome.tabs.query({})).find((t) => t.url?.split('#')[0] === page + query);
    if (open?.id !== undefined) {
      await chrome.tabs.update(open.id, { active: true });
      await chrome.windows.update(open.windowId, { focused: true });
    } else await chrome.tabs.create({ url: page + query });
  }, [origin]);

  /** 아직 찍지 않은 항목을 찍는다. again 이면 이미 찍은 항목도 다시 찍는다 */
  const start = useCallback(async (again = false) => {
    const root = folder.current;
    if (running.current || tabId === null || !origin || !root) return;
    // 찍는 동안 탭 주소와 패널 상태가 바뀌므로, 필요한 값은 모두 여기서 정해 둔다
    const home = tabUrl;
    running.current = true;
    stopped.current = false;
    let port: chrome.runtime.Port | null = null;
    let keepAlive = 0;
    try {
      const previous = again ? {} : await db.getReviewShots(origin);
      const shots: ReviewShots = {};
      /** url · at: 찍을 주소와 그 origin(고친 코드를 띄운 서버). place: 고친 코드의 자리 */
      const targets: { id: number; page: string; text: string; before: Blob; target: RecaptureTarget; url: string; at: string; place?: string }[] = [];
      /** 지난 회차에 찍은 화면이 남아 있을 수 있는 항목 */
      const stale: number[] = [];
      const reviewing = (await listItems(root)).filter((s) => !s.archived && s.status === '완료');
      for (const s of reviewing) {
        const files = await readItemFiles(root, s.id);
        if (!files) continue;
        const key = reviewKeyOf(files.text);
        const kept = previous[s.id];
        const target = recaptureTargetOf(files.text, await db.getItemModel(s.app ?? origin, s.id));
        const reason =
          s.kind === 'network' ? '네트워크 응답은 화면으로 비교할 수 없습니다.'
          : s.kind === 'paste' ? '붙여넣은 자료는 다시 찍을 자리가 없습니다.'
          : s.app !== origin ? `다른 주소(${s.app ?? '알 수 없음'})에서 담은 항목입니다.`
          : !files.before ? '수정 전 스크린샷이 없습니다.'
          : !target || new URL(target.url).origin !== origin ? '담은 자리의 정보가 이 브라우저에 없습니다.'
          : null;
        if (kept?.key === key) shots[s.id] = kept;
        else {
          stale.push(s.id);
          if (reason) shots[s.id] = { key, state: 'check', reason };
          else targets.push({ id: s.id, page: pagePath(target!.url), text: files.text, before: files.before!, target: target!, url: target!.url, at: origin });
        }
      }
      // 고친 코드가 있는 워크트리에서 켜진 개발 서버의 주소로 찍는다. 그 서버가 없으면 찍지 않고 이유를 남긴다
      const worktrees = targets.length ? await askServers(root).catch(() => null) : null;
      const missing: { id: number; place: string }[] = [];
      for (const t of [...targets]) {
        const plan = shotOrigin(t.target.url, fixPlaceOf(t.text), worktrees);
        if ('missing' in plan) {
          missing.push({ id: t.id, place: plan.place });
          shots[t.id] = { key: reviewKeyOf(t.text), state: 'check', reason: `고친 코드(${plan.place})를 띄운 개발 서버가 켜져 있지 않아 찍지 않았습니다.`, place: plan.place };
          targets.splice(targets.indexOf(t), 1);
        } else Object.assign(t, { at: plan.origin, url: withOrigin(t.target.url, plan.origin), place: plan.place });
      }
      // 지금 주소에서 찍을 것부터. 다른 주소로 옮기면 찍기 권한을 다시 받아야 한다
      const away = (t: { at: string }) => Number(t.at !== origin);
      targets.sort((a, b) => away(a) - away(b) || a.at.localeCompare(b.at) || a.url.localeCompare(b.url) || a.id - b.id);
      const pages = new Set(targets.map((t) => t.url)).size;
      if (!targets.length && missing.length) {
        say(`고친 코드를 띄운 개발 서버가 켜져 있지 않아 찍지 않았습니다: ${[...new Set(missing.map((m) => m.place))].join(', ')}`, 'warn');
      }
      if (targets.length) {
        let check = '';
        if (worktrees) {
          // 어느 주소에서 무엇을 찍는지. 모두 지금 주소라면 적지 않는다
          const groups = new Map<string, number[]>();
          for (const t of targets) groups.set(`${hostOf(t.at)}${t.place ? ` · ${t.place}` : ''}`, [...(groups.get(`${hostOf(t.at)}${t.place ? ` · ${t.place}` : ''}`) ?? []), t.id]);
          for (const m of missing) groups.set(`서버 없음 · ${m.place}`, [...(groups.get(`서버 없음 · ${m.place}`) ?? []), m.id]);
          const moves = targets.some((t) => t.at !== origin);
          // <all_urls> 가 있으면 옮겨도 바로 찍는다. 사이트 액세스를 줄였을 때만 아이콘을 알린다
          const askIcon = moves && !(await chrome.permissions.contains({ origins: [ALL_URLS] }).catch(() => false));
          if (moves || missing.length) {
            const line = ([where, ids]: [string, number[]]) => `${where}: ${ids.slice(0, 6).map((id) => `#${padId(id)}`).join(' ')}${ids.length > 6 ? ` 외 ${ids.length - 6}건` : ''}`;
            check = `고친 코드를 띄운 서버에서 찍습니다.\n${[...groups].map(line).join('\n')}${askIcon ? '\n다른 주소로 넘어갈 때마다 툴바의 PinProof 아이콘(Alt+Shift+B)을 한 번 눌러 주세요.' : ''}\n\n`;
          }
        } else {
          // 러너가 없으면 고친 코드의 자리만 맞춰 보게 한다
          const git = await readGitPlace(root).catch(() => null);
          const elsewhere = targets
            .map((t) => ({ id: t.id, where: fixElsewhere(fixPlaceOf(t.text), git) }))
            .filter((x): x is { id: number; where: string } => !!x.where);
          check = elsewhere.length
            ? `고친 코드가 연결한 폴더${git?.branch ? `(${git.branch})` : ''}와 다른 곳에 있습니다.\n${elsewhere
                .slice(0, 5)
                .map((x) => `#${padId(x.id)} ${x.where}`)
                .join('\n')}${elsewhere.length > 5 ? `\n외 ${elsewhere.length - 5}건` : ''}\n앱 탭의 개발 서버가 이 코드를 띄우고 있는지 확인하세요.\n\n`
            : '';
        }
        const ok = window.confirm(
          `${check}수정 후 화면을 찍을까요?\n\n이 탭에서 페이지 ${pages}개를 차례로 열어 항목 ${targets.length}개를 찍고, 지금 페이지로 돌아옵니다. 이 탭에 입력하던 내용은 사라질 수 있습니다.\n\n찍는 동안 다른 탭으로 옮기지 마세요.`,
        );
        if (!ok) return;
        const tab = await chrome.tabs.get(tabId);
        // 권한이 없으면 페이지를 옮기기 전에 알린다
        await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 1 }).catch((e) => {
          throw haltFor(String(e)) ?? e;
        });
        port = chrome.runtime.connect({ name: REVIEW_PORT });
        const hold = () => port?.postMessage({ tabId, url: home } satisfies ReviewPortMessage);
        hold();
        keepAlive = window.setInterval(hold, KEEP_ALIVE_MS);
        setProgress({ ids: targets.map((t) => t.id), done: 0, page: targets[0].page, stopping: false });
      }
      for (const id of stale) await writeAfterShot(root, id, null);
      await db.setReviewShots(origin, shots);

      /** 지금 앱 탭에 열려 있는 주소. 열지 못했으면 ok 가 false */
      let opened = { url: '', ok: false };
      let lastShot = Date.now();
      /** 찍기 권한을 확인한 origin. 시작할 때 지금 주소에서 확인했다 */
      let allowed = origin;
      /** <all_urls> 가 없으면(사이트 액세스를 "클릭 시"로 줄였으면) 다른 주소로 옮길 때 activeTab 이 거둬진다. 사용자가 아이콘을 누를 때까지 기다린다 */
      const allowCapture = async (at: string, place?: string) => {
        const { windowId } = await chrome.tabs.get(tabId);
        for (let asked = false; ; ) {
          if (stopped.current) throw new Halt('촬영을 멈췄습니다.');
          const error = await chrome.tabs.captureVisibleTab(windowId, { format: 'jpeg', quality: 1 }).then(() => null, (e) => String(e));
          if (!error) break;
          if (!(haltFor(error) && !error.includes(HIDDEN_TAB))) throw haltFor(error) ?? new Error(error);
          if (!asked) setProgress((p) => p && { ...p, waiting: `${hostOf(at)}${place ? ` · ${place}` : ''}` });
          asked = true;
          await sleep(700);
        }
        setProgress((p) => p && { ...p, waiting: undefined });
        allowed = at;
        lastShot = Date.now();
      };
      for (const [i, t] of targets.entries()) {
        if (stopped.current) throw new Halt('촬영을 멈췄습니다.');
        if (!(await chrome.tabs.get(tabId)).active) throw new Halt(LEFT_TAB);
        if (opened.url !== t.url) opened = { url: t.url, ok: await openPage(tabId, t.url) };
        if (opened.ok && t.at !== allowed) await allowCapture(t.at, t.place);
        let result: ReviewShot;
        const where = { ...(t.at !== origin ? { at: t.at } : {}), ...(t.place ? { place: t.place } : {}) };
        const fail = (reason: string): ReviewShot => ({ key: reviewKeyOf(t.text), state: 'check', reason, ...where });
        if (!opened.ok) result = fail(FAIL_REASON.open);
        else {
          await sleep(Math.max(0, lastShot + CAPTURE_GAP_MS - Date.now()));
          const shot = await Promise.race([
            send<RecaptureResult>(tabId, { type: 'bn:recapture', target: { ...t.target, url: t.url } }),
            sleep(RECAPTURE_TIMEOUT_MS).then(() => null),
          ]);
          lastShot = Date.now();
          if (!shot) result = fail(FAIL_REASON.silent);
          else if (shot.ok) {
            await writeAfterShot(root, t.id, shot.dataUrl);
            result = { ...(await judge(t.text, t.before, shot, t.target)), ...where };
          } else if (shot.reason === 'capture') {
            const halt = haltFor(shot.detail ?? '');
            if (halt) throw halt;
            result = fail(`Chrome 이 화면을 찍지 못했습니다(${shot.detail}).`);
          } else result = fail(FAIL_REASON[shot.reason]);
          // 응답이 없거나 다른 화면으로 넘어갔으면 다음 항목은 주소가 같아도 새로 연다
          if (!shot || (!shot.ok && shot.reason === 'moved')) opened = { url: '', ok: false };
        }
        shots[t.id] = result;
        await db.setReviewShots(origin, shots);
        setProgress((p) => p && { ...p, done: i + 1, page: targets[i + 1]?.page ?? p.page });
      }
      port?.disconnect();
      port = null;
      // 찍은 항목이 하나도 바뀌지 않았으면 수정 전 코드를 찍었을 가능성이 크다. 검수 탭을 열지 않고 알린다
      const taken = targets.map((t) => shots[t.id]).filter((s) => s.state !== 'check');
      if (taken.length && taken.every((s) => s.state === 'same')) {
        say(`찍은 ${taken.length}건이 모두 수정 전과 같습니다. 앱 탭이 고친 코드를 띄우는지 확인하고 [화면 다시 찍기]를 눌러 주세요.`, 'warn');
      } else if (targets.length || !missing.length) await openReview(origin);
    } catch (e) {
      say(e instanceof Halt ? e.message : `촬영 실패: ${String(e)}`, 'warn');
    } finally {
      window.clearInterval(keepAlive);
      // 포트를 끊으면 background 가 앱 탭을 원래 주소로 되돌린다
      port?.disconnect();
      running.current = false;
      setProgress(null);
    }
  }, [tabId, tabUrl, origin, folder, openReview, say]);

  const stop = useCallback(() => {
    stopped.current = true;
    setProgress((p) => p && { ...p, stopping: true });
  }, []);

  return { waiting, progress, shotCount, start, stop, openReview };
}

import { BRAND, selectorsOf } from '@pinproof/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { callRunnerHost } from '@/lib/runnerHost';
import {
  connectFolder,
  isSupportedUrl,
  LEGACY_CONFIRM,
  routeOf,
  sitePattern,
} from '@/lib/connect';
import { UPDATE_WORKFLOW_KEY } from '@/lib/build';
import * as db from '@/lib/db';
import { keepFolder } from '@/lib/keepFolder';
import {
  archiveRecord,
  deleteItem,
  deleteRecord,
  ensurePermission,
  hasLegacy,
  listItems,
  listRecords,
  listRunnerRequests,
  migrateLegacy,
  moveItem,
  nextItemId,
  readCategories,
  readItemFiles,
  readRunnerLog,
  readRunnerStatus,
  ensureProjectId,
  renameItemCategory,
  updateWorkflow,
  workflowEdited,
  workflowStatus,
  writeCategories,
  writeItem,
  writeRunnerRequest,
} from '@/lib/fs';
import type { WorkflowStatus } from '@/lib/fs';
import {
  copyPrompt,
  itemFileName,
  itemsPrompt,
  padId,
  pagePath,
  sameTarget,
} from '@/lib/markdown';
import {
  EvidenceEdit,
  MarkerInfo,
  MeasureReply,
  OverlayState,
  PANEL_PORT,
  PageSize,
  PortToContent,
  PortToPanel,
  ToContent,
  ToPanel,
} from '@/lib/messages';
import { evidenceFromTransfer } from '@/lib/paste';
import {
  DEFAULT_CATEGORY,
  Evidence,
  isRunnerReady,
  SEND_TARGET_LABEL,
  SEND_TARGETS,
  SendTarget,
  stoppedRequestFor,
  Item,
  ItemEditField,
  ItemSummary,
  newRunnerRequest,
  PendingItemSave,
  RecordSummary,
  RunnerRequest,
  RunnerStatus,
} from '@/lib/types';
import { nowStamp } from '@/lib/stamp';
import { ReviewTarget, useReview } from './useReview';
import { useCollect } from './useCollect';
import {
  buildHandoffEvent,
  buildVerdictEvent,
  type CollectVia,
} from '@/lib/collect';
import {
  isCategorySaving,
  isItemSaving,
  leftoverSaves,
  useActiveSaves,
} from './useActiveSaves';

export type Connection = 'none' | 'prompt' | 'granted';

const params = new URLSearchParams(location.search);
/** e2e 테스트용: ?tab=<id> 로 대상 탭 고정, ?opfs=1 로 폴더 대신 OPFS 사용 */
const FIXED_TAB = params.get('tab') ? Number(params.get('tab')) : null;
const USE_OPFS = params.get('opfs') === '1';

/** 패널에 보이는 항목: 파일 요약(상태·넘김·처리 기록) + 이 브라우저의 편집용 원본(증거 전체, 다른 주소면 없음) */
export interface ItemView {
  summary: ItemSummary;
  item: Item | null;
}

/** 페이지 위 마커로 보여줄 항목(위치가 있는 증거만) */
function markerOf(item: Item): MarkerInfo | null {
  const e = item.evidence;
  if (e.kind === 'network' || e.kind === 'paste') return null;
  const c = e.component;
  return {
    uid: e.uid,
    num: item.id,
    category: item.category,
    kind: e.kind,
    page: pagePath(e.url),
    note: e.note,
    selector: e.selector,
    anchor: e.anchor,
    label: e.label,
    tag: e.tag,
    others: e.others?.map(({ selector, label, tag }) => ({
      selector,
      label,
      tag,
    })),
    quote: e.quote?.exact,
    rect: e.rect ? { width: e.rect.width, height: e.rect.height } : undefined,
    component: c?.chain.length ? c.chain.slice(0, 3).join(' › ') : undefined,
    source: c?.source
      ? `${c.source}${c.sourceApprox ? ' 근처' : ''}`
      : undefined,
  };
}

export function usePinProof() {
  const [tabId, setTabId] = useState<number | null>(FIXED_TAB);
  /** 대상 탭의 화면(뷰포트) 크기. 페이지와 이어지지 않았으면 null */
  const [pageSize, setPageSize] = useState<PageSize | null>(null);
  const [tabUrl, setTabUrl] = useState<string>('');
  const [connection, setConnection] = useState<Connection>('none');
  /** 러너(apps/runner)의 연결 표시와 최근 요청. 러너가 없으면 null · [] */
  const [runnerStatus, setRunnerStatus] = useState<RunnerStatus | null>(null);
  const [runnerRequests, setRunnerRequests] = useState<RunnerRequest[]>([]);
  /** 연결한 PINProof 서버로 넘긴 항목의 원문과 검수 판정을 보낸다(docs/decisions/collection.md). 미연결이면 아무것도 하지 않는다 */
  const collect = useCollect();
  const collectOn = collect.connected && collect.enabled;
  const recordHandoff = collect.record;
  /** 보내기의 대상(이 브라우저에 기억) */
  const [sendTarget, setSendTargetState] = useState<SendTarget>('background');
  const requestStates = useRef(new Map<string, RunnerRequest['state']>());
  /** 러너를 이 컴퓨터에 설치했는지(Chrome 에 등록), 이 프로젝트를 러너에 연결했는지. 확인 전이면 null */
  const [runnerHost, setRunnerHost] = useState<{
    installed: boolean;
    linked: boolean;
  } | null>(null);
  const [runnerLinking, setRunnerLinking] = useState(false);
  const [folderName, setFolderName] = useState('');
  /** 옛 기록(이슈 단위, 읽기 전용) */
  const [records, setRecords] = useState<RecordSummary[]>([]);
  const [categories, setCategories] = useState<string[]>([DEFAULT_CATEGORY]);
  /** 지금 담을 카테고리(앱별) */
  const [category, setCategoryState] = useState<string>(DEFAULT_CATEGORY);
  const [summaries, setSummaries] = useState<ItemSummary[]>([]);
  const [models, setModels] = useState<Map<number, Item>>(new Map());
  const [pendingSaves, setPendingSaves] = useState<PendingItemSave[]>([]);
  const [savingUids, setSavingUids] = useState<Set<string>>(new Set());
  const { activeSaves, holdSave } = useActiveSaves();
  const [notice, setNotice] = useState<{
    text: string;
    kind: 'ok' | 'warn';
  } | null>(null);
  /** 방금 담은 증거(uid). 패널에서 그 항목을 펼쳐 보여준다 */
  const [freshUid, setFreshUid] = useState<string | null>(null);
  /** 프로젝트의 WORKFLOW.md가 옛 버전이면 패널 맨 아래에 [업데이트] 버튼을 보여준다 */
  const [workflow, setWorkflow] = useState<WorkflowStatus | null>(null);
  /** 이전 이름(BugNotes)의 .bugnotes/ 폴더가 남아 있으면 [옮기기] 버튼을 보여준다 */
  const [legacy, setLegacy] = useState(false);
  /** 선택 스킬(/trace-screen-data) 설치 상태. 없으면 [설치], 옛 버전이면 [업데이트] */

  /** localhost 가 아닌 탭에서, 사용자가 이 사이트를 켜 두었는지 */
  const [siteAllowed, setSiteAllowed] = useState(false);
  const local = isSupportedUrl(tabUrl);
  const pattern = local ? null : sitePattern(tabUrl);
  const origin =
    local || (pattern && siteAllowed) ? new URL(tabUrl).origin : null;
  const originRef = useRef(origin);
  originRef.current = origin;
  const handleRef = useRef<FileSystemDirectoryHandle | null>(null);
  const modelsRef = useRef(models);
  modelsRef.current = models;
  const categoryRef = useRef(category);
  categoryRef.current = category;
  const noteTimers = useRef(
    new Map<number, { timer: number; release: () => void }>(),
  );
  /** 저장 대기 목록을 읽은 순서. 늦게 끝난 옛 읽기가 새 목록을 덮지 않게 한다 */
  const pendingReads = useRef({ started: 0, shown: 0 });
  const saveRuns = useRef(new Map<string, Promise<boolean>>());
  const latestSaveRevision = useRef(new Map<string, string>());
  /** 항목을 연달아 만들 때 번호가 겹치지 않게 차례로 */
  const creating = useRef<Promise<unknown>>(Promise.resolve());
  const pendingFlash = useRef<{
    url: string;
    selectors: string[];
    uid: string;
    arrived?: () => void;
  } | null>(null);
  const portRef = useRef<chrome.runtime.Port | null>(null);

  /** 패널 목록: 이 주소에서 만든 대기 항목 / 다른 주소의 대기 항목(읽기 전용) / 검수 대기(완료했지만 승인 전, 주소와 상관없이) / 보관함 */
  const views = useMemo(() => {
    const view = (s: ItemSummary): ItemView => ({
      summary: s,
      item: s.app === origin ? (models.get(s.id) ?? null) : null,
    });
    const pending = summaries.filter((s) => !s.archived && s.status === '대기');
    const mine = pending.filter((s) => s.app === origin).map(view);
    const others = pending.filter((s) => s.app !== origin).map(view);
    const reviewing = summaries.filter(
      (s) => !s.archived && s.status === '완료',
    );
    const archived = summaries.filter((s) => s.archived).map(view);
    return { mine, others, reviewing, archived };
  }, [summaries, models, origin]);

  const nextNumber = useMemo(() => {
    if (connection !== 'granted') return null;
    const ids = [
      ...records.map((r) => r.id),
      ...summaries.map((s) => s.id),
      ...pendingSaves.map((s) => s.item.id),
    ];
    return (ids.length ? Math.max(...ids) : 0) + 1;
  }, [connection, records, summaries, pendingSaves]);

  const overlayState = useMemo<OverlayState>(() => {
    const markers: MarkerInfo[] = [];
    for (const v of views.mine) {
      const m = v.item && markerOf(v.item);
      if (m) markers.push(m);
    }
    return {
      category,
      categories: categories.includes(category)
        ? categories
        : [...categories, category],
      nextNumber,
      markers,
    };
  }, [views, category, categories, nextNumber]);
  const overlayRef = useRef(overlayState);
  overlayRef.current = overlayState;

  const say = useCallback((text: string, kind: 'ok' | 'warn' = 'ok') => {
    setNotice({ text, kind });
    window.setTimeout(
      () => setNotice((n) => (n?.text === text ? null : n)),
      3500,
    );
  }, []);

  // ---------- 대상 탭 추적 ----------
  useEffect(() => {
    const refresh = async () => {
      if (FIXED_TAB !== null) {
        const t = await chrome.tabs.get(FIXED_TAB);
        setTabUrl(t.url ?? '');
        return;
      }
      const [t] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (t?.id !== undefined) {
        setTabId(t.id);
        setTabUrl(t.url ?? '');
      }
    };
    refresh();
    const onActivated = () => refresh();
    const onUpdated = (id: number, info: chrome.tabs.OnUpdatedInfo) => {
      if (info.url !== undefined || info.status === 'complete') {
        if (FIXED_TAB === null || id === FIXED_TAB) refresh();
      }
    };
    chrome.tabs.onActivated.addListener(onActivated);
    chrome.tabs.onUpdated.addListener(onUpdated);
    return () => {
      chrome.tabs.onActivated.removeListener(onActivated);
      chrome.tabs.onUpdated.removeListener(onUpdated);
    };
  }, []);

  // ---------- 사이트별 켜기 (localhost 가 아닌 배포 주소 등) ----------
  useEffect(() => {
    if (!pattern) {
      setSiteAllowed(false);
      return;
    }
    const check = () =>
      chrome.permissions
        .contains({ origins: [pattern] })
        .then(setSiteAllowed, () => setSiteAllowed(false));
    check();
    chrome.permissions.onAdded.addListener(check);
    chrome.permissions.onRemoved.addListener(check);
    return () => {
      chrome.permissions.onAdded.removeListener(check);
      chrome.permissions.onRemoved.removeListener(check);
    };
  }, [pattern]);

  /** 권한 확인 → 스크립트 등록을 맞출 때까지 기다림 → 탭 새로고침(네트워크 기록은 페이지 맨 처음에 들어가야 함) */
  const toggleSite = useCallback(
    async (on: boolean) => {
      if (!pattern || tabId === null) return;
      const ok = on
        ? await chrome.permissions.request({ origins: [pattern] })
        : await chrome.permissions.remove({ origins: [pattern] });
      if (!ok) return;
      setSiteAllowed(on);
      await chrome.runtime
        .sendMessage({ type: 'bn:sync-sites' })
        .catch(() => {});
      await chrome.tabs.reload(tabId);
    },
    [pattern, tabId],
  );
  const enableSite = useCallback(() => toggleSite(true), [toggleSite]);
  const disableSite = useCallback(() => toggleSite(false), [toggleSite]);

  const toContent = useCallback(
    async <T = unknown>(msg: ToContent): Promise<T | null> => {
      if (tabId === null) return null;
      try {
        return (await chrome.tabs.sendMessage(tabId, msg)) as T;
      } catch {
        return null;
      }
    },
    [tabId],
  );

  // ---------- 페이지 위 툴바·마커 (포트) ----------
  /** 패널이 열려 있는 동안 그 탭의 content script 와 포트를 잇는다. 끊기면 페이지의 툴바·마커가 사라진다 */
  /** 상태를 보낸다. 포트가 이미 끊겼으면 false */
  const postState = useCallback((port: chrome.runtime.Port): boolean => {
    try {
      port.postMessage({
        type: 'bn:state',
        state: overlayRef.current,
      } satisfies PortToContent);
      return true;
    } catch {
      if (portRef.current === port) portRef.current = null;
      return false;
    }
  }, []);

  const connectPort = useCallback(() => {
    portRef.current?.disconnect();
    portRef.current = null;
    setPageSize(null);
    if (tabId === null || !origin) return;
    try {
      const port = chrome.tabs.connect(tabId, { name: PANEL_PORT });
      portRef.current = port;
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        if (portRef.current !== port) return;
        portRef.current = null;
        setPageSize(null);
      });
      port.onMessage.addListener((msg: PortToPanel) => {
        if (msg.type === 'bn:size' && portRef.current === port)
          setPageSize(msg.size);
      });
      postState(port);
    } catch {
      portRef.current = null;
    }
  }, [tabId, origin, postState]);

  useEffect(() => {
    connectPort();
    return () => {
      portRef.current?.disconnect();
      portRef.current = null;
    };
  }, [connectPort]);

  useEffect(() => {
    if (portRef.current) postState(portRef.current);
  }, [overlayState, postState]);

  const loadPendingSaves = useCallback(async (h: FileSystemDirectoryHandle) => {
    const read = ++pendingReads.current.started;
    const saves = await db.listPendingSaves(h);
    if (read < pendingReads.current.shown) return;
    pendingReads.current.shown = read;
    setPendingSaves(saves);
  }, []);

  // ---------- 앱(origin)별 상태 로드 ----------
  /** 폴더를 읽는다: 옛 기록·항목·카테고리. 완료로 바뀐 항목은 검수 대기로 남는다 */
  const refreshRecords = useCallback(async () => {
    const h = handleRef.current;
    if (!h) return;
    await loadPendingSaves(h);
    if (!(await ensurePermission(h, false))) return;
    try {
      setSummaries(await listItems(h));
      setCategories(await readCategories(h));
      setRecords(await listRecords(h));
      setWorkflow(await workflowStatus(h));
      setLegacy(await hasLegacy(h));
      setRunnerStatus(await readRunnerStatus(h));
      setRunnerRequests(await listRunnerRequests(h));
    } catch (e) {
      say(`기록 목록을 읽지 못했습니다: ${String(e)}`, 'warn');
    }
  }, [loadPendingSaves, say]);

  const attemptSave = useCallback(
    async (
      save: PendingItemSave,
      requestPermission = false,
    ): Promise<boolean> => {
      const uid = save.item.evidence.uid;
      const previous = saveRuns.current.get(uid) ?? Promise.resolve(false);
      const run: Promise<boolean> = previous
        .catch(() => false)
        .then(async () => {
          const current = await db.getPendingSave(uid);
          if (!current || current.revision !== save.revision) {
            // 그사이 지웠거나 더 새 저장이 생겼다. 맡은 것을 내려놓기 전에 목록부터 맞춘다
            if (handleRef.current) await loadPendingSaves(handleRef.current);
            return false;
          }
          if (save.revision && !latestSaveRevision.current.has(uid))
            latestSaveRevision.current.set(uid, save.revision);
          setSavingUids((uids) => new Set(uids).add(save.item.evidence.uid));
          try {
            if (!(await ensurePermission(save.folder, requestPermission)))
              throw new Error('폴더 쓰기 권한이 필요합니다.');
            const summary = await writeItem(
              save.folder,
              { ...save.item, updated: nowStamp() },
              save.create,
              save.fields,
            );
            const item = {
              ...save.item,
              category: summary.category,
              status: summary.status,
              sent: summary.sent,
              evidence: { ...save.item.evidence, note: summary.note },
            };
            const settled = await db.settlePendingSave(save, { item });
            const folder = handleRef.current;
            const sameFolder =
              folder && (await folder.isSameEntry(save.folder));
            if (
              settled &&
              sameFolder &&
              handleRef.current === folder &&
              latestSaveRevision.current.get(uid) === save.revision &&
              item.app === originRef.current
            ) {
              modelsRef.current = new Map(modelsRef.current).set(item.id, item);
              setModels(modelsRef.current);
            }
            return settled;
          } catch (e) {
            if (await db.settlePendingSave(save, { error: String(e) }))
              say(`파일 저장 실패: ${String(e)}`, 'warn');
            return false;
          } finally {
            setSavingUids((uids) => {
              const next = new Set(uids);
              next.delete(save.item.evidence.uid);
              return next;
            });
            const h = handleRef.current;
            if (h) await loadPendingSaves(h);
          }
        });
      saveRuns.current.set(uid, run);
      void run
        .finally(() => {
          if (saveRuns.current.get(uid) === run) saveRuns.current.delete(uid);
        })
        .catch(() => {});
      return run;
    },
    [origin, loadPendingSaves, say],
  );

  const queueSave = useCallback(
    async (
      item: Item,
      create: boolean,
      fields: ItemEditField[],
    ): Promise<PendingItemSave | null> => {
      const h = handleRef.current;
      if (!h) return null;
      const revision = crypto.randomUUID();
      latestSaveRevision.current.set(item.evidence.uid, revision);
      const save = await db.queuePendingSave(item, h, create, fields, revision);
      await loadPendingSaves(h);
      return save;
    },
    [loadPendingSaves],
  );

  const persistItem = useCallback(
    async (
      item: Item,
      create = false,
      fields: ItemEditField[] = ['note', 'category', 'sent'],
    ): Promise<boolean> => {
      const release = holdSave(
        item,
        fields.every((field) => field === 'sent') ? 'sent' : 'edit',
      );
      try {
        const save = await queueSave(item, create, fields);
        return save ? await attemptSave(save) : false;
      } finally {
        release();
      }
    },
    [holdSave, queueSave, attemptSave],
  );

  const retrySave = useCallback(
    async (uid: string) => {
      const h = handleRef.current;
      if (!h) return;
      const save = (await db.listPendingSaves(h)).find(
        (entry) => entry.item.evidence.uid === uid,
      );
      if (!save) return;
      const release = holdSave(save.item, 'retry');
      try {
        if (!(await attemptSave(save, true))) return;
        await refreshRecords();
        say(`#${padId(save.item.id)} 항목을 저장했습니다.`);
      } finally {
        release();
      }
    },
    [holdSave, attemptSave, refreshRecords, say],
  );

  /** 증거 하나로 지금 카테고리에 새 항목을 만든다 */
  const createItem = useCallback(
    (evidence: Evidence, category: string): Promise<Item | null> => {
      const run = creating.current.then(async () => {
        const h = handleRef.current;
        if (!origin || !h || !(await ensurePermission(h, false))) return null;
        const pending = await db.listPendingSaves(h);
        if (pending.some((save) => save.item.evidence.uid === evidence.uid))
          return null;
        const item: Item = {
          id: Math.max(
            await nextItemId(h),
            ...pending.map((save) => save.item.id + 1),
          ),
          category,
          status: '대기',
          created: nowStamp(),
          app: origin,
          evidence: { ...evidence, letter: undefined },
        };
        return (await persistItem(item, true)) ? item : null;
      });
      creating.current = run.catch(() => {});
      return run;
    },
    [origin, persistItem],
  );

  /** 러너에게 인사한다. 러너가 꺼져 있으면 이때 켜지고, 이 프로젝트가 연결되어 있는지 알려 준다 */
  const probeRunner = useCallback(
    async (h: FileSystemDirectoryHandle | null) => {
      const hello = await callRunnerHost({ type: 'hello' });
      if (!hello?.ok) {
        setRunnerHost({ installed: false, linked: false });
        return;
      }
      if (!h) {
        setRunnerHost({ installed: true, linked: false });
        return;
      }
      const reply = await callRunnerHost({
        type: 'hello',
        projectId: await ensureProjectId(h),
      });
      setRunnerHost({
        installed: true,
        linked: Boolean(reply?.ok && reply.linked),
      });
    },
    [],
  );

  /** 처리 절차를 최신으로 바꾼다. 확장프로그램이 써 준 그대로면 바로, 직접 고친 내용이 있을 수 있으면 물어보고 */
  const replaceWorkflow = useCallback(
    async (h: FileSystemDirectoryHandle) => {
      try {
        const status = await workflowStatus(h);
        if (!status) return;
        if (
          (await workflowEdited(h)) &&
          !window.confirm(
            '.pinproof/WORKFLOW.md 에 직접 고친 내용이 있는 것 같습니다. 업데이트하면 그 내용은 사라집니다.\n\n남길 규칙은 .pinproof/WORKFLOW.local.md 에 먼저 옮겨 두세요. 그 파일은 업데이트해도 바뀌지 않습니다.\n\n계속할까요?',
          )
        )
          return;
        await updateWorkflow(h);
        if (handleRef.current === h) setWorkflow(await workflowStatus(h));
        say(`처리 절차를 v${status.latest}로 업데이트했습니다.`);
      } catch (e) {
        say(`업데이트 실패: ${String(e)}`, 'warn');
      }
    },
    [say],
  );

  const upgradeWorkflow = useCallback(async () => {
    if (handleRef.current) await replaceWorkflow(handleRef.current);
  }, [replaceWorkflow]);

  /** [업데이트] 로 확장프로그램을 다시 켠 뒤라면, 누른 화면의 폴더가 이어졌을 때 처리 절차까지 마저 바꾼다 */
  const finishUpdate = useCallback(
    async (at: string, h: FileSystemDirectoryHandle) => {
      const { [UPDATE_WORKFLOW_KEY]: pending } =
        await chrome.storage.local.get(UPDATE_WORKFLOW_KEY);
      if (pending !== at) return;
      await chrome.storage.local.remove(UPDATE_WORKFLOW_KEY);
      await replaceWorkflow(h);
    },
    [replaceWorkflow],
  );

  const loadOrigin = useCallback(async () => {
    handleRef.current = null;
    setWorkflow(null);
    setLegacy(false);
    setConnection('none');
    setFolderName('');
    setRecords([]);
    setSummaries([]);
    setModels(new Map());
    setPendingSaves([]);
    setCategories([DEFAULT_CATEGORY]);
    setRunnerStatus(null);
    setRunnerRequests([]);
    requestStates.current.clear();
    if (!origin) return;
    const h = await db.getHandle(origin);
    const granted = !!h && (await ensurePermission(h, false));
    if (h) {
      handleRef.current = h;
      await loadPendingSaves(h);
      setFolderName(h.name);
      setConnection(granted ? 'granted' : 'prompt');
    }
    if (granted) void keepFolder(origin);
    void probeRunner(granted ? h : null).catch(() => setRunnerHost(null));
    setCategoryState((await db.getCurrentCategory(origin)) ?? DEFAULT_CATEGORY);
    setModels(new Map((await db.listItemModels(origin)).map((i) => [i.id, i])));
    if (!granted) return;
    // 예전 방식의 흔적 정리: 작성 중 이슈 표시는 지우고(기록 파일은 읽기 전용으로 남음),
    // 브라우저에만 있던 옛 증거는 기본 카테고리의 항목(파일)으로 옮긴다
    await db.setDraftId(origin, null);
    const oldInbox = await db.listInbox(origin);
    for (const ev of oldInbox) {
      if (await createItem(ev, DEFAULT_CATEGORY)) await db.removeInbox(ev.uid);
    }
    await refreshRecords();
    await finishUpdate(origin, h);
  }, [
    origin,
    createItem,
    loadPendingSaves,
    refreshRecords,
    probeRunner,
    finishUpdate,
  ]);

  useEffect(() => {
    loadOrigin();
  }, [loadOrigin]);

  useEffect(() => {
    if (connection !== 'granted') return;
    // 에이전트가 항목을 완료로 바꿨는지·처리 기록을 덧붙였는지 반영하기 위해 주기적으로 다시 읽는다
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshRecords();
    }, 5000);
    return () => window.clearInterval(t);
  }, [connection, refreshRecords]);

  /** 검수: 앱 탭을 담은 화면으로 옮긴다. 이미 그 화면이면 고친 코드가 보이도록 새로 읽는다. 다 뜨면 그 요소를 반짝인다 */
  const openForReview = useCallback(
    async ({ url, selectors, uid, arrived }: ReviewTarget) => {
      if (tabId === null) return;
      pendingFlash.current = selectors.length
        ? { url, selectors, uid, arrived }
        : null;
      if (url === tabUrl) await chrome.tabs.reload(tabId);
      else await chrome.tabs.update(tabId, { url });
    },
    [tabId, tabUrl],
  );
  const measure = useCallback(
    async (selector: string, tag?: string) =>
      (await toContent<MeasureReply>({ type: 'bn:measure', selector, tag }))
        ?.measured ?? null,
    [toContent],
  );
  const review = useReview({
    folder: handleRef,
    waiting: views.reviewing,
    say,
    reload: refreshRecords,
    open: openForReview,
    measure,
    recordVerdict: collect.recordVerdict,
    recordUndone: collect.recordUndone,
  });

  /** 지금 담을 카테고리(앱별로 기억) */
  const setCategory = useCallback(
    (name: string) => {
      setCategoryState(name);
      if (origin) db.setCurrentCategory(origin, name);
    },
    [origin],
  );

  // ---------- 담기 (content script 메시지) ----------
  const onCaptured = useCallback(
    async (evidence: Evidence, picked?: string) => {
      if (!origin) return;
      if (connection !== 'granted') {
        say('먼저 프로젝트 폴더를 연결해주세요.', 'warn');
        return;
      }
      // 이 화면에서 이미 담은(대기 중인) 대상이면 새로 담지 않고 그 항목을 가리킨다
      const page = pagePath(evidence.url);
      const existing = [...modelsRef.current.values()].find(
        (i) =>
          i.status === '대기' &&
          pagePath(i.evidence.url) === page &&
          sameTarget(i.evidence, evidence),
      );
      if (existing && views.mine.some((v) => v.summary.id === existing.id)) {
        setFreshUid(null);
        window.setTimeout(() => setFreshUid(existing.evidence.uid), 0);
        say(
          `이미 #${padId(existing.id)}(${existing.category})로 담은 요소입니다.`,
          'warn',
        );
        return;
      }
      // 팝오버가 열린 사이 그 카테고리를 지우거나 이름을 바꿨으면 지금 카테고리로 담는다
      const to =
        picked &&
        (categories.includes(picked) || picked === categoryRef.current)
          ? picked
          : categoryRef.current;
      const item = await createItem(evidence, to);
      if (!item) return false;
      // 팝오버에서 고른 카테고리를 다음 담기의 기본값으로 기억한다
      if (to !== categoryRef.current) setCategory(to);
      setFreshUid(item.evidence.uid);
      await refreshRecords();
      return true;
    },
    [
      origin,
      connection,
      views,
      categories,
      createItem,
      setCategory,
      refreshRecords,
      say,
    ],
  );

  /** 메모: 편집용 원본은 바로, 파일은 잠시 모았다가 쓴다 */
  const updateNote = useCallback(
    (id: number, note: string) => {
      const item = modelsRef.current.get(id);
      if (!item || !origin) return;
      const next = { ...item, evidence: { ...item.evidence, note } };
      modelsRef.current = new Map(modelsRef.current).set(id, next);
      setModels(modelsRef.current);
      const waiting = noteTimers.current.get(id);
      const release = waiting?.release ?? holdSave(next, 'edit');
      queueSave(next, false, ['note']);
      window.clearTimeout(waiting?.timer);
      const timer = window.setTimeout(() => {
        noteTimers.current.delete(id);
        persistItem(modelsRef.current.get(id) ?? next, false, ['note']).then(
          refreshRecords,
        );
        release(); // 이제 persistItem 이 맡는다
      }, 600);
      noteTimers.current.set(id, { timer, release });
    },
    [origin, holdSave, queueSave, persistItem, refreshRecords],
  );

  /** 기다리는 메모 저장을 그만둔다. 돌려준 함수는 저장 대기 목록을 다시 읽은 뒤에 부른다(먼저 부르면 지운 자료가 상자에 잠깐 보인다) */
  const cancelNoteSave = useCallback((id: number): (() => void) => {
    const waiting = noteTimers.current.get(id);
    window.clearTimeout(waiting?.timer);
    noteTimers.current.delete(id);
    return () => waiting?.release();
  }, []);

  const moveItemTo = useCallback(
    async (id: number, to: string) => {
      const item = modelsRef.current.get(id);
      if (!item || item.category === to) return;
      if (!(await persistItem({ ...item, category: to }, false, ['category'])))
        return;
      await refreshRecords();
      say(`#${padId(id)} 를 "${to}"(으)로 옮겼습니다.`);
    },
    [persistItem, refreshRecords, say],
  );

  /**
   * 항목 삭제(md·스크린샷·편집용 원본). 패널에서 지울 때는(대기·보관함 모두) 한 번 확인을 받는다.
   * 페이지 위 편집 팝오버의 삭제는 확인 창이 패널 쪽에 떠서 흐름이 끊기므로 묻지 않는다(ask = false).
   */
  const removeItem = useCallback(
    async (id: number, archived: boolean, ask = true) => {
      const h = handleRef.current;
      if (!h || !origin) return;
      if (
        ask &&
        !window.confirm(
          `${archived ? '보관한 항목' : '항목'} #${padId(id)} 를 삭제할까요?\n\nmd 파일과 스크린샷이 지워지며 되돌릴 수 없습니다.`,
        )
      )
        return;
      const release = cancelNoteSave(id);
      try {
        const pending = (await db.listPendingSaves(h)).filter(
          (save) => save.item.id === id,
        );
        for (const save of pending) {
          await db.removePendingSave(save.item.evidence.uid);
          latestSaveRevision.current.delete(save.item.evidence.uid);
        }
        await Promise.all(
          pending.map((save) => saveRuns.current.get(save.item.evidence.uid)),
        );
        await deleteItem(h, id, archived);
        await db.deleteItemModel(origin, id);
        setModels((m) => {
          const n = new Map(m);
          n.delete(id);
          return n;
        });
        await refreshRecords();
      } catch (e) {
        say(String(e), 'warn');
      } finally {
        release();
      }
    },
    [origin, cancelNoteSave, refreshRecords, say],
  );

  /**
   * 고른 보관함 항목(다른 주소에서 만든 것 포함)의 md·스크린샷·편집용 원본을 지운다. question 으로 한 번 확인을 받는다(취소하면 false).
   * [보관함 비우기]와 [정리](날짜로 고르기)가 함께 쓴다
   */
  const removeArchived = useCallback(
    async (list: ItemSummary[], question: string): Promise<boolean> => {
      const h = handleRef.current;
      if (!h || !origin) return false;
      if (
        !list.length ||
        !window.confirm(
          `${question}\n\nmd 파일과 스크린샷이 지워지며 되돌릴 수 없습니다.`,
        )
      )
        return false;
      const releases: (() => void)[] = [];
      try {
        const ids = new Set(list.map((summary) => summary.id));
        const pending = (await db.listPendingSaves(h)).filter((save) =>
          ids.has(save.item.id),
        );
        for (const save of pending) {
          releases.push(cancelNoteSave(save.item.id));
          await db.removePendingSave(save.item.evidence.uid);
          latestSaveRevision.current.delete(save.item.evidence.uid);
        }
        await Promise.all(
          pending.map((save) => saveRuns.current.get(save.item.evidence.uid)),
        );
        for (const s of list) {
          releases.push(cancelNoteSave(s.id));
          await deleteItem(h, s.id, true);
          await db.deleteItemModel(s.app ?? origin, s.id);
        }
        setModels((m) => {
          const n = new Map(m);
          for (const s of list) n.delete(s.id);
          return n;
        });
        say(`보관함 항목 ${list.length}개를 삭제했습니다.`);
      } catch (e) {
        say(String(e), 'warn');
      }
      try {
        await refreshRecords();
      } finally {
        releases.forEach((release) => release());
      }
      return true;
    },
    [origin, cancelNoteSave, refreshRecords, say],
  );

  /** 보관함 비우기: 보관함 항목 전부 */
  const clearArchive = useCallback(() => {
    const list = summaries.filter((s) => s.archived);
    return removeArchived(
      list,
      `보관함 항목 ${list.length}개를 모두 삭제할까요?`,
    );
  }, [summaries, removeArchived]);

  /** 보관함에서 되돌리기: 다시 대기 항목으로 */
  const restoreItem = useCallback(
    async (id: number) => {
      const h = handleRef.current;
      if (!h || !origin) return;
      try {
        await moveItem(h, id, false);
        const item = modelsRef.current.get(id);
        if (item) {
          const next = { ...item, status: '대기' as const };
          setModels((m) => new Map(m).set(id, next));
          await db.setItemModel(origin, next);
        }
        await refreshRecords();
        say(`#${padId(id)} 를 되돌렸습니다.`);
      } catch (e) {
        say(String(e), 'warn');
      }
    },
    [origin, refreshRecords, say],
  );

  /** 넘긴 항목에 넘긴 시각을 남기고, PINProof 서버에 연결돼 있으면 항목마다 사건을 보낸다 */
  const markSent = useCallback(
    async (ids: number[], via: CollectVia) => {
      const sent = nowStamp();
      let saved = true;
      const handed: Item[] = [];
      for (const id of ids) {
        const item = modelsRef.current.get(id);
        if (!item) continue;
        handed.push(item);
        if (!(await persistItem({ ...item, sent }, false, ['sent'])))
          saved = false;
      }
      await refreshRecords();
      if (collectOn) {
        // 전송은 넘기기를 기다리게 하지 않는다. 반려 기록은 항목 md 에서 읽는다
        const h = handleRef.current;
        void Promise.all(
          handed.map(async (item) => ({
            item,
            text:
              (h &&
                (await readItemFiles(h, item.id).catch(() => null))?.text) ||
              '',
          })),
        ).then((entries) => recordHandoff(entries, via, runnerStatus?.agent));
      }
      return saved;
    },
    [persistItem, refreshRecords, collectOn, recordHandoff, runnerStatus],
  );

  /** 프롬프트를 복사하고, 넘긴 항목에 넘긴 시각을 남긴다 */
  const sendItems = useCallback(
    async (ids: number[], prompt: string) => {
      await navigator.clipboard.writeText(prompt);
      return markSent(ids, 'copy');
    },
    [markSent],
  );

  const copyItem = useCallback(
    async (id: number) => {
      if (await sendItems([id], itemsPrompt([itemFileName(id)])))
        say(`#${padId(id)} 프롬프트를 복사했습니다.`);
    },
    [sendItems, say],
  );

  /** 카테고리째 넘길 항목: 아직 넘기지 않은 대기 항목만. 없으면 대기 항목 전부를 다시 */
  const categoryTargets = useCallback(
    (name: string) => {
      const pending = views.mine.filter((v) => v.summary.category === name);
      const fresh = pending.filter((v) => !v.summary.sent);
      return {
        ids: (fresh.length ? fresh : pending).map((v) => v.summary.id),
        fresh: fresh.length > 0,
      };
    },
    [views],
  );

  const copyCategory = useCallback(
    async (name: string) => {
      const { ids, fresh } = categoryTargets(name);
      if (ids.length === 0) {
        say(`"${name}"에 넘길 대기 항목이 없습니다.`, 'warn');
        return;
      }
      if (await sendItems(ids, itemsPrompt(ids.map(itemFileName), name))) {
        say(
          fresh
            ? `"${name}"의 새 항목 ${ids.length}건을 복사했습니다.`
            : `"${name}"의 대기 항목 ${ids.length}건을 다시 복사했습니다.`,
        );
      }
    },
    [categoryTargets, sendItems, say],
  );

  /** 러너에게 카테고리의 항목을 보낸다. 러너가 고른 에이전트로 처리하고, 결과는 항목 파일로 돌아온다 */
  /**
   * 보내는 곳이 터미널 · Claude 앱이면 호스트가 그 항목들로 새 대화형 세션을 연다. 요청 파일은 만들지 않는다.
   * 처리 결과는 프롬프트 복사 때처럼 항목 파일의 완료로만 돌아온다. 열었으면 true
   */
  const launchInteractive = useCallback(
    async (ids: number[], category: string | undefined) => {
      const h = handleRef.current;
      if (!h || sendTarget === 'background') return false;
      const reply = await callRunnerHost({
        type: 'launch',
        projectId: await ensureProjectId(h),
        target: sendTarget,
        items: ids.map(itemFileName),
        category,
      });
      if (reply?.ok) {
        // 보낸 기록을 남긴다. 앞서 미완료 · 실패한 요청의 표시가 이 기록으로 가려진다(러너는 launched 를 처리하지 않는다)
        await writeRunnerRequest(h, {
          ...newRunnerRequest(ids.map(itemFileName), category),
          state: 'launched',
          target: sendTarget,
        }).catch(() => {});
        return true;
      }
      say(
        `${SEND_TARGET_LABEL[sendTarget]}에서 열지 못했습니다: ${reply ? reply.error : `${BRAND} 업데이트를 다시 실행해 주세요`}`,
        'warn',
      );
      return false;
    },
    [sendTarget, say],
  );

  const sendCategory = useCallback(
    async (name: string) => {
      const h = handleRef.current;
      const { ids, fresh } = categoryTargets(name);
      if (!h || ids.length === 0) return;
      if (sendTarget !== 'background') {
        if (
          (await launchInteractive(ids, name)) &&
          (await markSent(ids, sendTarget))
        )
          say(
            `"${name}"의 항목 ${ids.length}건을 ${SEND_TARGET_LABEL[sendTarget]}에서 열었습니다.`,
          );
        return;
      }
      try {
        await writeRunnerRequest(
          h,
          newRunnerRequest(ids.map(itemFileName), name),
        );
      } catch (e) {
        say(`보내지 못했습니다: ${String(e)}`, 'warn');
        return;
      }
      if (await markSent(ids, 'background'))
        say(
          fresh
            ? `"${name}"의 새 항목 ${ids.length}건을 보냈습니다.`
            : `"${name}"의 대기 항목 ${ids.length}건을 다시 보냈습니다.`,
        );
    },
    [categoryTargets, markSent, say, sendTarget, launchInteractive],
  );

  /** 항목 하나만 러너에 보낸다. 요청의 카테고리는 그 항목의 카테고리 */
  const sendItem = useCallback(
    async (id: number) => {
      const h = handleRef.current;
      const item = modelsRef.current.get(id);
      if (!h || !item) return;
      if (sendTarget !== 'background') {
        if (
          (await launchInteractive([id], item.category)) &&
          (await markSent([id], sendTarget))
        )
          say(
            `#${padId(id)} 를 ${SEND_TARGET_LABEL[sendTarget]}에서 열었습니다.`,
          );
        return;
      }
      try {
        await writeRunnerRequest(
          h,
          newRunnerRequest([itemFileName(id)], item.category),
        );
      } catch (e) {
        say(`보내지 못했습니다: ${String(e)}`, 'warn');
        return;
      }
      if (await markSent([id], 'background'))
        say(`#${padId(id)} 를 보냈습니다.`);
    },
    [markSent, say, sendTarget, launchInteractive],
  );

  // 러너가 요청을 끝내면 한 번 알린다. 패널을 처음 열었을 때 이미 끝나 있던 요청은 알리지 않는다
  useEffect(() => {
    const seen = requestStates.current;
    for (const r of runnerRequests) {
      const before = seen.get(r.id);
      if (before && before !== r.state) {
        if (r.state === 'done')
          say(`"${r.category ?? '항목'}" 처리를 마쳤습니다.`);
        if (r.state === 'incomplete' && r.handedOff)
          say(`"${r.category ?? '항목'}" 처리를 터미널로 넘겼습니다.`);
        else if (r.state === 'incomplete' && r.stopped)
          say(
            `"${r.category ?? '항목'}" 처리를 멈췄습니다. 항목은 대기로 남았습니다.`,
          );
        else if (r.state === 'incomplete') {
          const done = r.completed?.length ?? 0;
          say(
            `"${r.category ?? '항목'}" 처리가 미완료로 끝났습니다${done ? ` (완료 ${done}건 · 미완료 ${r.incomplete?.length ?? 0}건)` : ''}.`,
            'warn',
          );
        }
        if (r.state === 'failed')
          say(
            `"${r.category ?? '항목'}" 처리가 실패했습니다: ${r.error ?? '로그를 확인하세요'}`,
            'warn',
          );
      }
      seen.set(r.id, r.state);
    }
  }, [runnerRequests, say]);

  // ---------- 카테고리 ----------
  const addCategory = useCallback(
    async (raw: string) => {
      const h = handleRef.current;
      const name = raw.trim();
      if (!h || !name) return;
      if (!categories.includes(name)) {
        await writeCategories(h, [...categories, name]);
        setCategories(await readCategories(h));
      }
      setCategory(name);
    },
    [categories, setCategory],
  );

  const renameCategory = useCallback(
    async (from: string, raw: string) => {
      const h = handleRef.current;
      const to = raw.trim();
      if (!h || !to || from === to || from === DEFAULT_CATEGORY) return;
      if (categories.includes(to)) {
        say(`"${to}" 카테고리가 이미 있습니다.`, 'warn');
        return;
      }
      const changed = await renameItemCategory(h, from, to);
      await writeCategories(
        h,
        categories.map((c) => (c === from ? to : c)),
      );
      const changedKeys = new Map(
        changed.map((summary) => [`${summary.app}#${summary.id}`, summary]),
      );
      for (const item of await db.listAllItemModels()) {
        const summary = changedKeys.get(`${item.app}#${item.id}`);
        if (!summary) continue;
        const next = { ...item, category: to, status: summary.status };
        await db.setItemModel(item.app, next);
        if (item.app === origin)
          modelsRef.current = new Map(modelsRef.current).set(item.id, next);
      }
      setModels(modelsRef.current);
      for (const save of await db.listPendingSaves(h)) {
        if (save.item.category === from) {
          const next = await db.setPendingSave({
            ...save,
            item: { ...save.item, category: to },
          });
          latestSaveRevision.current.set(
            save.item.evidence.uid,
            next.revision!,
          );
        }
      }
      if (categoryRef.current === from) setCategory(to);
      await refreshRecords();
    },
    [origin, categories, setCategory, refreshRecords, say],
  );

  /**
   * 카테고리 삭제. 늘 한 번 묻는다.
   * 대기 항목이 있으면(다른 주소에서 담은 것 포함) 확인하면 그 항목(md·스크린샷·편집용 원본)까지 지운다.
   * 검수 대기와 보관함 항목은 지우지 않는다(카테고리 이름을 그대로 가짐).
   */
  const deleteCategory = useCallback(
    async (name: string) => {
      const h = handleRef.current;
      if (!h || !origin || name === DEFAULT_CATEGORY) return;
      const pending = summaries.filter(
        (s) => !s.archived && s.status === '대기' && s.category === name,
      );
      if (
        !window.confirm(
          pending.length
            ? `"${name}" 카테고리와 대기 항목 ${pending.length}개를 삭제할까요?\n\n항목의 md 파일과 스크린샷이 지워지며 되돌릴 수 없습니다. 검수 대기와 보관함 항목은 그대로 남습니다.`
            : `"${name}" 카테고리를 삭제할까요?\n\n대기 항목이 없는 카테고리입니다. 검수 대기와 보관함 항목은 그대로 남습니다.`,
        )
      )
        return;
      const releases: (() => void)[] = [];
      try {
        const pendingSaves = await db.listPendingSaves(h);
        for (const s of pending) {
          releases.push(cancelNoteSave(s.id));
          await deleteItem(h, s.id, false);
          await db.deleteItemModel(s.app ?? origin, s.id);
        }
        for (const save of pendingSaves) {
          if (pending.some((summary) => summary.id === save.item.id)) {
            await db.removePendingSave(save.item.evidence.uid);
          } else if (save.item.category === name) {
            const next = await db.setPendingSave({
              ...save,
              item: { ...save.item, category: DEFAULT_CATEGORY },
              fields: [
                ...new Set([...(save.fields ?? []), 'category' as const]),
              ],
            });
            latestSaveRevision.current.set(
              save.item.evidence.uid,
              next.revision!,
            );
          }
        }
        await loadPendingSaves(h);
        if (pending.length) {
          setModels((m) => {
            const n = new Map(m);
            for (const s of pending) n.delete(s.id);
            return n;
          });
        }
        await writeCategories(
          h,
          categories.filter((c) => c !== name),
        );
        if (categoryRef.current === name) setCategory(DEFAULT_CATEGORY);
      } catch (e) {
        say(String(e), 'warn');
      }
      try {
        await refreshRecords();
      } finally {
        releases.forEach((release) => release());
      }
    },
    [
      origin,
      categories,
      summaries,
      setCategory,
      cancelNoteSave,
      loadPendingSaves,
      refreshRecords,
      say,
    ],
  );

  /** 페이지 위 편집 팝오버에서 고친 내용 반영 */
  const onEdit = useCallback(
    (uid: string, edit: EvidenceEdit) => {
      const item = [...modelsRef.current.values()].find(
        (i) => i.evidence.uid === uid,
      );
      if (!item) return;
      if (edit.action === 'note') updateNote(item.id, edit.note);
      else removeItem(item.id, false, false);
    },
    [updateNote, removeItem],
  );

  useEffect(() => {
    const listener = (
      msg: ToPanel,
      sender: chrome.runtime.MessageSender,
      sendResponse: (r?: unknown) => void,
    ) => {
      if (sender.tab?.id !== tabId) return;
      if (msg.type === 'bn:captured') {
        onCaptured(msg.evidence, msg.category);
        sendResponse({ ok: true });
      } else if (msg.type === 'bn:mode') {
        sendResponse({ ok: true });
      } else if (msg.type === 'bn:edit') {
        onEdit(msg.uid, msg.edit);
        sendResponse({ ok: true });
      } else if (msg.type === 'bn:hello') {
        setTabUrl(msg.url);
        // 페이지를 새로 읽으면 content script 가 새로 뜨므로 포트를 다시 잇는다
        if (!portRef.current || !postState(portRef.current)) connectPort();
        const pf = pendingFlash.current;
        if (pf && msg.url === pf.url) {
          pendingFlash.current = null;
          window.setTimeout(() => {
            void toContent({
              type: 'bn:flash',
              selectors: pf.selectors,
              uid: pf.uid,
            });
            pf.arrived?.();
          }, 700);
        }
        sendResponse({ ok: true });
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [tabId, onCaptured, onEdit, toContent, connectPort, postState]);

  // ---------- 폴더 연결 ----------
  /** 연결한 폴더를 러너에도 연결한다. 러너가 디스크에서 이 폴더를 찾고, 못 찾으면 폴더 선택 창으로 묻는다 */
  const linkRunner = useCallback(async () => {
    const h = handleRef.current;
    if (!h) return;
    setRunnerLinking(true);
    try {
      const reply = await callRunnerHost({
        type: 'link',
        projectId: await ensureProjectId(h),
        folderName: h.name,
      });
      if (!reply) {
        say(
          `에이전트를 연결하지 못했습니다. ${BRAND} 업데이트를 다시 실행해 주세요.`,
          'warn',
        );
      } else if (!reply.ok) {
        if (!reply.cancelled)
          say(`에이전트를 연결하지 못했습니다: ${reply.error}`, 'warn');
      } else {
        setRunnerHost({ installed: true, linked: true });
        say('에이전트를 연결했습니다.');
        // 러너가 켜져 연결 표시를 쓰면 [보내기] 가 나타난다
        window.setTimeout(() => void refreshRecords(), 2000);
      }
    } catch (e) {
      say(`에이전트를 연결하지 못했습니다: ${String(e)}`, 'warn');
    } finally {
      setRunnerLinking(false);
    }
  }, [refreshRecords, say]);

  /** 폴더를 골라 연결한다. withRunner 면 러너에도 연결한다 */
  /** 폴더를 고르고 연결한다. 연결했으면 true(패널이 티켓을 붙이는 전환을 보여 준다) */
  const connect = useCallback(
    async (withRunner = false): Promise<boolean> => {
      if (!origin) return false;
      let root: FileSystemDirectoryHandle;
      try {
        root = USE_OPFS
          ? await navigator.storage.getDirectory()
          : await (
              window as unknown as {
                showDirectoryPicker: (
                  o: object,
                ) => Promise<FileSystemDirectoryHandle>;
              }
            ).showDirectoryPicker({
              mode: 'readwrite',
              id: 'pinproof-project',
            });
      } catch (e) {
        const name = (e as DOMException).name;
        if (name === 'AbortError') return false;
        // 사이드 패널에서 폴더 선택이 막히는 환경이면 익스텐션 탭에서 대신 고른다
        await chrome.tabs.create({
          url: chrome.runtime.getURL(
            `/connect.html?origin=${encodeURIComponent(origin)}`,
          ),
        });
        return false;
      }
      const ok = await connectFolder(origin, root, {
        confirmLegacy: () => USE_OPFS || window.confirm(LEGACY_CONFIRM),
      });
      if (ok) {
        await loadOrigin();
        say(`"${root.name}" 폴더에 연결했습니다.`);
        if (withRunner) await linkRunner();
      }
      return ok;
    },
    [origin, loadOrigin, linkRunner, say],
  );

  const reconnect = useCallback(async () => {
    const h = handleRef.current;
    if (!h) return;
    if (await ensurePermission(h, true)) {
      setConnection('granted');
      loadOrigin();
    }
  }, [loadOrigin]);

  const moveLegacy = useCallback(async () => {
    const h = handleRef.current;
    if (!h) return;
    const ok = window.confirm(
      '이전 이름(BugNotes)의 .bugnotes/ 폴더를 .pinproof/ 로 옮깁니다.\n\n- 기록·스크린샷·보관함 복사 (이미 있는 파일은 덮어쓰지 않음)\n- 모두 옮기면 .bugnotes/ 와 이전 커맨드 /bugnotes 삭제, .git/info/exclude 에 .pinproof/ 추가\n\n계속할까요?',
    );
    if (!ok) return;
    try {
      const { skipped } = await migrateLegacy(h);
      await refreshRecords();
      if (skipped.length)
        say(
          `번호가 겹치는 기록(${skipped.map((n) => `#${padId(n)}`).join(', ')})은 옮기지 않았습니다. .bugnotes/ 에 남아 있습니다.`,
          'warn',
        );
      else
        say(
          '.bugnotes/ 를 .pinproof/ 로 옮겼습니다. 커맨드는 이제 /pinproof 입니다.',
        );
    } catch (e) {
      say(`옮기기 실패: ${String(e)}`, 'warn');
    }
  }, [refreshRecords, say]);

  const disconnect = useCallback(async () => {
    if (!origin) return;
    await db.removeHandle(origin);
    await loadOrigin();
  }, [origin, loadOrigin]);

  // 보내는 곳: 이 브라우저에 기억한다
  useEffect(() => {
    void chrome.storage.local.get(SEND_TARGET_KEY).then((v) => {
      const saved = v[SEND_TARGET_KEY] as SendTarget;
      if (SEND_TARGETS.includes(saved)) setSendTargetState(saved);
    });
  }, []);
  const setSendTarget = useCallback((target: SendTarget) => {
    setSendTargetState(target);
    void chrome.storage.local.set({ [SEND_TARGET_KEY]: target });
  }, []);

  // connect.html 탭에서 연결을 마치면 다시 읽는다
  useEffect(() => {
    const onChange = (
      changes: Record<string, chrome.storage.StorageChange>,
    ) => {
      if (changes.lastConnected) loadOrigin();
    };
    chrome.storage.local.onChanged.addListener(onChange);
    return () => chrome.storage.local.onChanged.removeListener(onChange);
  }, [loadOrigin]);

  /** 클립보드 붙여넣기·끌어다 놓기로 받은 이미지/텍스트를 지금 카테고리의 항목으로 담는다 */
  const addPasted = useCallback(
    async (dt: DataTransfer) => {
      if (!tabUrl || !origin) return;
      const items = await evidenceFromTransfer(dt, {
        url: tabUrl,
        route: routeOf(tabUrl),
      });
      if (items.length === 0) {
        say('붙여넣을 이미지나 텍스트가 없습니다.', 'warn');
        return;
      }
      let saved = 0;
      for (const ev of items) if (await onCaptured(ev)) saved++;
      if (saved) say(`붙여넣은 자료 ${saved}개를 담았습니다.`);
    },
    [tabUrl, origin, onCaptured, say],
  );

  const goTo = useCallback(
    async (ev: Evidence) => {
      if (tabId === null || !ev.selector) {
        if (tabId !== null && ev.url !== tabUrl)
          await chrome.tabs.update(tabId, { url: ev.url });
        return;
      }
      if (ev.url === tabUrl) {
        const res = await toContent<{ found: boolean }>({
          type: 'bn:flash',
          selectors: selectorsOf(ev),
          uid: ev.uid,
        });
        if (!res) say('이 탭에서 요소를 찾지 못했습니다.', 'warn');
        return;
      }
      pendingFlash.current = {
        url: ev.url,
        selectors: selectorsOf(ev),
        uid: ev.uid,
      };
      await chrome.tabs.update(tabId, { url: ev.url });
    },
    [tabId, tabUrl, toContent, say],
  );

  /** 목록에서 고른 증거가 지금 페이지(주소 전체가 같은 화면)에 있으면 그 마커를 반짝인다 */
  const locate = useCallback(
    (ev: Evidence) => {
      if (!ev.selector || !tabUrl || pagePath(ev.url) !== pagePath(tabUrl))
        return;
      toContent({ type: 'bn:flash', selectors: selectorsOf(ev), uid: ev.uid });
    },
    [tabUrl, toContent],
  );

  /** 요청의 실행 로그(진행 보기) */
  const readRequestLog = useCallback(async (request: RunnerRequest) => {
    const h = handleRef.current;
    return h ? readRunnerLog(h, request.log) : '';
  }, []);

  /**
   * 요청 하나를 터미널 새 창(러너의 watch)으로 연다. 처리 중이면 진행이 이어 보이고 Ctrl+C 로 멈춰 직접 지시할 수 있다.
   * 터미널을 열 수 없으면 이어 열기 명령을 복사한다.
   */
  const openRunnerTerminal = useCallback(
    async (
      request: RunnerRequest,
      app: 'terminal' | 'desktop' = 'terminal',
    ) => {
      const h = handleRef.current;
      if (!h) return;
      const reply = await callRunnerHost({
        type: 'open',
        projectId: await ensureProjectId(h),
        requestId: request.id,
        app,
      });
      if (reply?.ok) {
        say(
          app === 'desktop'
            ? 'Claude 앱에서 열었습니다.'
            : '터미널을 열었습니다.',
        );
        return;
      }
      if (app === 'desktop') {
        say(
          `Claude 앱에서 열지 못했습니다: ${reply ? reply.error : `${BRAND} 업데이트를 다시 실행해 주세요`}`,
          'warn',
        );
        return;
      }
      const why = reply
        ? reply.error
        : `${BRAND} 업데이트를 다시 실행해 주세요`;
      if (request.resumeCommand) {
        await navigator.clipboard.writeText(request.resumeCommand);
        say(
          `터미널을 열지 못해 이어 열기 명령을 복사했습니다(${why}).`,
          'warn',
        );
      } else {
        say(`터미널을 열지 못했습니다: ${why}`, 'warn');
      }
    },
    [say],
  );

  /** 백그라운드 요청을 멈춘다. 항목은 대기로 남고, 결과(멈춤)는 요청 파일을 다시 읽어 보인다 */
  const stopRunnerRequest = useCallback(
    async (request: RunnerRequest) => {
      const h = handleRef.current;
      if (!h) return;
      const reply = await callRunnerHost({
        type: 'stop',
        projectId: await ensureProjectId(h),
        requestId: request.id,
      });
      if (reply?.ok)
        say(
          request.state === 'queued'
            ? '보내기를 취소했습니다.'
            : '멈추는 중입니다.',
        );
      else
        say(
          `멈추지 못했습니다: ${reply ? reply.error : `${BRAND} 업데이트를 다시 실행해 주세요`}`,
          'warn',
        );
    },
    [say],
  );

  // ---------- 옛 기록(읽기 전용: 복사·보관·삭제) ----------
  const copyRecord = useCallback(
    async (fileName: string, archived = false) => {
      await navigator.clipboard.writeText(copyPrompt(fileName, archived));
      say('프롬프트를 복사했습니다.');
    },
    [say],
  );

  const archive = useCallback(
    async (summary: RecordSummary) => {
      const h = handleRef.current;
      if (!h || !origin) return;
      try {
        await archiveRecord(h, summary.id, summary.archived);
        await refreshRecords();
        say(
          summary.archived
            ? `#${summary.id} 를 되돌렸습니다.`
            : `#${summary.id} 를 보관했습니다.`,
        );
      } catch (e) {
        say(String(e), 'warn');
      }
    },
    [origin, refreshRecords, say],
  );

  /** 옛 기록 삭제(되돌릴 수 없음) */
  const removeRecord = useCallback(
    async (id: number, title: string, archived: boolean) => {
      const h = handleRef.current;
      if (!h || !origin) return;
      const label = `#${padId(id)} "${title || '제목 없음'}"`;
      const ok = window.confirm(
        `${label} 기록을 삭제할까요?\n\nmd 파일과 스크린샷이 프로젝트 폴더에서 지워지며 되돌릴 수 없습니다.\n(나중에 다시 볼 수도 있다면 [보관]을 쓰세요)`,
      );
      if (!ok) return;
      try {
        await deleteRecord(h, id, archived);
        await db.deleteRecordModel(origin, id);
        await refreshRecords();
        say(`${label} 기록을 삭제했습니다.`);
      } catch (e) {
        say(String(e), 'warn');
      }
    },
    [origin, refreshRecords, say],
  );

  /** 고른 옛 기록 삭제(되돌릴 수 없음). question 으로 한 번 확인을 받는다(취소하면 false). [이전 기록 모두 삭제]와 [정리]가 함께 쓴다 */
  const removeRecords = useCallback(
    async (list: RecordSummary[], question: string): Promise<boolean> => {
      const h = handleRef.current;
      if (!h || !origin) return false;
      const ok =
        list.length > 0 &&
        window.confirm(
          `${question}\n\n보관한 기록까지 md 파일과 스크린샷이 프로젝트 폴더에서 지워지며 되돌릴 수 없습니다.`,
        );
      if (!ok) return false;
      // 이미 사라진 파일(다른 탭·에이전트가 먼저 지움)이 있어도 멈추지 않고 나머지를 지운다
      const failed: string[] = [];
      for (const r of list) {
        try {
          await deleteRecord(h, r.id, r.archived);
          await db.deleteRecordModel(r.app ?? origin, r.id);
        } catch {
          failed.push(`#${padId(r.id)}`);
        }
      }
      if (failed.length)
        say(
          `이전 기록 ${list.length - failed.length}개를 삭제했습니다. ${failed.join(', ')} 는 지우지 못했습니다.`,
          'warn',
        );
      else say(`이전 기록 ${list.length}개를 삭제했습니다.`);
      await refreshRecords();
      return true;
    },
    [origin, refreshRecords, say],
  );

  /** 옛 기록 전부 삭제(보관한 기록 포함) */
  const clearRecords = useCallback(
    () =>
      removeRecords(
        records,
        `이전 기록 ${records.length}개를 모두 삭제할까요?`,
      ),
    [records, removeRecords],
  );

  return {
    tabUrl,
    origin,
    /** localhost 가 아닌 http(s) 탭이면 그 사이트의 권한 패턴 */
    sitePattern: pattern,
    enableSite,
    disableSite,
    connection,
    folderName,
    notice,
    /** 저장에 실패했거나 패널을 닫아 끝나지 못한 저장. 정상으로 진행 중인 저장은 빠진다 */
    pendingSaves: leftoverSaves(pendingSaves, activeSaves),
    /** 저장이 끝나기 전에 넘기거나 옮기거나 지우면 안 되는 항목 · 카테고리인지 */
    itemSaving: (summary: ItemSummary) => isItemSaving(activeSaves, summary),
    categorySaving: (name: string, list: ItemView[]) =>
      isCategorySaving(
        activeSaves,
        origin,
        name,
        list.map((v) => v.summary),
      ),
    savingUids,
    /** 진행 중이거나 남은 저장이 하나라도 있는지 */
    saving: pendingSaves.length > 0 || activeSaves.length > 0,
    retrySave,
    freshUid,
    workflow,
    upgradeWorkflow,
    legacy,
    moveLegacy,
    connect,
    reconnect,
    disconnect,
    // 카테고리·항목
    pageSize,
    categories,
    category,
    setCategory,
    addCategory,
    renameCategory,
    deleteCategory,
    items: views.mine,
    otherItems: views.others,
    archivedItems: views.archived,
    review,
    updateNote,
    moveItemTo,
    removeItem,
    restoreItem,
    clearArchive,
    removeArchived,
    copyItem,
    copyCategory,
    sendCategory,
    sendItem,
    /** 러너가 켜져 있어 백그라운드로 보낼 수 있는지 */
    runnerReady: isRunnerReady(runnerStatus),
    /** 보내는 곳과, 그곳으로 [보내기] 를 쓸 수 있는지. 백그라운드는 러너가 켜져 있어야 하고, 터미널 · Claude 앱은 호스트에 연결만 돼 있으면 된다 */
    sendTarget,
    setSendTarget,
    sendReady:
      sendTarget === 'background'
        ? isRunnerReady(runnerStatus)
        : Boolean(runnerHost?.installed && runnerHost.linked),
    /** 보내기 버튼의 이름에 쓰는 에이전트 */
    sendAgent:
      sendTarget === 'background'
        ? (runnerStatus?.agent ?? '에이전트')
        : 'Claude',
    runnerAgent: runnerStatus?.agent,
    /** 러너를 설치했는지 · 이 프로젝트를 연결했는지 · 연결 중인지 */
    runnerInstalled: runnerHost?.installed ?? false,
    runnerLinked: runnerHost?.linked ?? false,
    runnerLinking,
    linkRunner,
    /** 이 카테고리에서 러너가 아직 끝내지 않은 요청 */
    runnerPending: (name: string) =>
      runnerRequests.find(
        (r) =>
          r.category === name &&
          (r.state === 'queued' || r.state === 'running'),
      ),
    /** 이 항목이 든 마지막 요청이 끝났는데 항목이 완료되지 않았으면 그 요청(멈춘 이유 · 이어 열기) */
    runnerStoppedItem: (id: number) =>
      stoppedRequestFor(runnerRequests, itemFileName(id)),
    readRequestLog,
    openRunnerTerminal,
    stopRunnerRequest,
    runnerPendingItem: (id: number) =>
      runnerRequests.find(
        (r) =>
          r.items.includes(itemFileName(id)) &&
          (r.state === 'queued' || r.state === 'running'),
      ),
    addPasted,
    goTo,
    locate,
    // 옛 기록(읽기 전용)
    records,
    copyRecord,
    archive,
    removeRecord,
    clearRecords,
    removeRecords,
    // PINProof 서버
    collect,
    /** 연결하기 전에 보여 줄, 지금 항목으로 만든 보낼 사건의 예시. 항목이 없으면 null */
    collectPreview: () => {
      const v = views.mine[0] ?? views.archived[0];
      const item = v && modelsRef.current.get(v.summary.id);
      if (!item) return null;
      const installId = '(처음 연결할 때 만듦)';
      return [
        buildHandoffEvent({
          item,
          text: '',
          via: 'copy',
          installId,
          id: '(넘길 때마다 새로 만듦)',
        }),
        buildVerdictEvent({
          uid: item.evidence.uid,
          installId,
          id: '(검수할 때마다 새로 만듦)',
          rejected: { type: '기타', memo: '(반려할 때 쓴 메모)' },
          cause: '(에이전트가 처리 기록에 적은 원인 요약)',
          rules: [{ name: '(처리할 때 적용한 규칙 이름)', version: 1 }],
        }),
      ];
    },
  };
}

/** 보내는 곳을 기억하는 chrome.storage.local 키 */
const SEND_TARGET_KEY = 'pinproof.sendTarget';

export type PanelModel = ReturnType<typeof usePinProof>;

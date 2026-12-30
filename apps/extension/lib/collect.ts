/**
 * 넘긴 항목의 원문과 검수 판정 수집: 사용자가 연결한 자기 PINProof 서버로만 보낸다(docs/decisions/collection.md).
 * 기본은 미연결이고, 주소와 토큰을 넣어 연결하면 넘길 때(프롬프트 복사 · 보내기) 항목마다, 검수할 때 판정마다 사건 하나를 대기열에 넣어 보낸다.
 * 보내지 못한 사건은 브라우저 저장소에 쌓아 두었다가 다시 보낸다. 넘기기는 전송과 상관없이 그대로 된다.
 * 서버가 받는 필드의 정본은 apps/server/src/fields.mjs 이고, 이 파일은 그 가운데 결정 문서가 정한 필드만 만든다.
 */
import type { EvidenceKind, Item } from './types';
import { envOf, findResultHeading } from './markdown';
import { REJECT_TYPES, type RejectType, type SentRule } from './review';

export {
  DEFAULT_HOST,
  SERVER_COMMAND,
  SERVER_CONTAINER,
  TOKEN_COMMAND,
  isInsecureHost,
  normalizeHost,
} from '@pinproof/shared';

/** 넘긴 방법: 프롬프트 복사와 [보내기] 의 보내는 곳 */
export type CollectVia = 'copy' | 'background' | 'terminal' | 'desktop';

/** 서버로 보내는 넘김 하나. 키와 값은 apps/server/src/fields.mjs 의 normalizeEvent 와 같다 */
export interface HandoffEvent {
  id: string;
  type: 'handoff';
  uid: string;
  installId: string;
  at: string;
  memo: string;
  expected?: string;
  kind: EvidenceKind;
  target?: { text?: string; tag?: string };
  category?: string;
  previousRejection?: { type: RejectCode; memo?: string };
  env: 'local' | 'deployed';
  via: CollectVia;
  agent?: string;
}

/** 반려 유형을 서버의 영어 코드로(REJECT_TYPES 와 같은 순서) */
export const REJECT_CODES = [
  'unchanged',
  'changed-differently',
  'broke-elsewhere',
  'other',
] as const;
export type RejectCode = (typeof REJECT_CODES)[number];

/** 서버로 보내는 검수 판정 하나. 처리 기록은 파일 경로가 들어 있어 원인 요약과 적용한 규칙(lib/review.ts 의 causeOf · sentRulesOf)만 보낸다 */
export interface VerdictEvent {
  id: string;
  type: 'verdict';
  uid: string;
  installId: string;
  at: string;
  result: 'approved' | 'rejected';
  rejection?: { type: RejectCode; memo?: string };
  /** 에이전트가 적은 원인 요약. 반려면 틀린 원인일 수 있다 */
  cause?: string;
  /** 이번 처리에 적용한 규칙과 버전. 빈 배열은 쓴 규칙이 없음, 없으면 기록 없음 */
  rules?: SentRule[];
}

/** 앞서 보낸 판정을 되돌렸다는 사건 */
export interface VerdictUndoneEvent {
  id: string;
  type: 'verdict_undone';
  uid: string;
  installId: string;
  at: string;
  verdictId: string;
}

export type CollectEvent = HandoffEvent | VerdictEvent | VerdictUndoneEvent;

/** 판정과 원인, 적용한 규칙을 받는 서버의 스키마 버전(/health 의 schema, apps/server/src/db.mjs 의 MIGRATIONS). 이보다 옛 서버는 판정을 거절하거나 원인 · 규칙을 버린다 */
export const VERDICT_SCHEMA = 4;

/** 담은 대상의 글자는 맥락이므로 길면 자른다(서버 상한과 같은 값) */
export const MAX_TARGET_TEXT = 2000;
/** 쌓아 둘 수 있는 사건 수. 넘으면 오래된 것부터 버린다 */
export const MAX_QUEUE = 2000;
/** 한 요청에 담는 사건 수(서버 MAX_EVENTS_PER_REQUEST 이하) */
export const BATCH_SIZE = 100;

/** 메모에서 `기대:` 로 시작하는 문단. 없으면 undefined */
export function expectedOf(note: string): string | undefined {
  const lines = note.split(/\r?\n/);
  const start = lines.findIndex((line) => /^\s*기대\s*[:：]/.test(line));
  if (start === -1) return undefined;
  const out = [lines[start].replace(/^\s*기대\s*[:：]\s*/, '')];
  for (const line of lines.slice(start + 1)) {
    if (!line.trim()) break;
    out.push(line);
  }
  const text = out.join('\n').trim();
  return text || undefined;
}

/**
 * 반려된 뒤 아직 다시 처리되지 않았으면 그 반려의 유형과 메모. 처리 기록에 반려보다 늦은 기록이 있으면 null
 * (반려 블록은 lib/review.ts 의 rejectedText 가 쓴다)
 */
export function pendingRejectionOf(
  text: string,
): { type: RejectCode; memo?: string } | null {
  const at = findResultHeading(text);
  if (at === -1) return null;
  const lines = text
    .slice(at)
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim())
    .filter(Boolean);
  const head = lines.findLastIndex((line) => line.startsWith('### 반려'));
  if (head === -1) return null;
  let type: RejectType | undefined;
  let memo: string | undefined;
  for (const line of lines.slice(head + 1)) {
    const t = line.match(/^- 반려 유형: (.+)$/);
    const m = line.match(/^- 반려 메모: (.+)$/);
    if (t) type = REJECT_TYPES.find((r) => r === t[1].trim());
    else if (m) memo = m[1].trim();
    else return null; // 반려 뒤에 다시 처리한 기록이 있다
  }
  if (!type) return null;
  return rejectionOf(type, memo);
}

const rejectionOf = (type: RejectType, memo?: string) => ({
  type: REJECT_CODES[REJECT_TYPES.indexOf(type)],
  ...(memo ? { memo } : {}),
});

/** 담은 대상의 글자와 태그. 붙여넣기 항목은 붙인 자료를 보내지 않는다 */
function targetOf(item: Item): HandoffEvent['target'] {
  const ev = item.evidence;
  if (ev.kind === 'paste') return undefined;
  const text =
    ev.quote?.exact || ev.text || ev.label || ev.regionTexts?.join(' ') || '';
  const target = {
    ...(text.trim() ? { text: text.trim().slice(0, MAX_TARGET_TEXT) } : {}),
    ...(ev.tag ? { tag: ev.tag.toLowerCase().slice(0, 64) } : {}),
  };
  return Object.keys(target).length ? target : undefined;
}

/** 시간대가 붙은 지금 시각: 2026-12-20T10:42:00+09:00 */
export function isoWithOffset(d = new Date()): string {
  const p = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${sign}${p(off / 60)}:${p(off % 60)}`;
}

/**
 * 넘긴 항목 하나를 사건으로 만든다. 결정 문서의 "보내는 것" 만 담고, 주소 · 소스 경로 · HTML · 스크린샷 · 프로젝트는 넣지 않는다.
 * @param text 항목 md 원문(반려 기록을 읽는다). 못 읽었으면 빈 문자열
 */
export function buildHandoffEvent(args: {
  item: Item;
  text: string;
  via: CollectVia;
  installId: string;
  agent?: string;
  id?: string;
  now?: Date;
}): HandoffEvent {
  const { item, text, via, installId, agent } = args;
  const memo = item.evidence.note;
  const expected = expectedOf(memo);
  const target = targetOf(item);
  const rejection = pendingRejectionOf(text);
  return {
    id: args.id ?? crypto.randomUUID(),
    type: 'handoff',
    uid: item.evidence.uid,
    installId,
    at: isoWithOffset(args.now),
    memo,
    ...(expected ? { expected } : {}),
    kind: item.evidence.kind,
    ...(target ? { target } : {}),
    ...(item.category ? { category: item.category } : {}),
    ...(rejection ? { previousRejection: rejection } : {}),
    env: envOf(item.app),
    via,
    ...(agent && via !== 'copy' ? { agent } : {}),
  };
}

/** 검수 판정 하나를 사건으로 만든다. rejected 가 없으면 승인 */
export function buildVerdictEvent(args: {
  uid: string;
  installId: string;
  rejected?: { type: RejectType; memo?: string };
  cause?: string;
  rules?: SentRule[];
  id?: string;
  now?: Date;
}): VerdictEvent {
  const { uid, installId, rejected, cause, rules } = args;
  return {
    id: args.id ?? crypto.randomUUID(),
    type: 'verdict',
    uid,
    installId,
    at: isoWithOffset(args.now),
    result: rejected ? 'rejected' : 'approved',
    ...(rejected
      ? { rejection: rejectionOf(rejected.type, rejected.memo) }
      : {}),
    ...(cause ? { cause } : {}),
    ...(rules ? { rules } : {}),
  };
}

/** 보낸 판정을 되돌린 사건 */
export function buildUndoneEvent(
  verdict: { id: string; uid: string },
  installId: string,
): VerdictUndoneEvent {
  return {
    id: crypto.randomUUID(),
    type: 'verdict_undone',
    uid: verdict.uid,
    installId,
    at: isoWithOffset(),
    verdictId: verdict.id,
  };
}

// ── 설정과 대기열 ─────────────────────────────────────────────

export interface CollectSettings {
  /** 서버 주소(끝의 / 없음). 비었으면 미연결 */
  host: string;
  token: string;
  /** 연결은 두고 잠시 멈출 수 있다 */
  enabled: boolean;
  /** 처음 연결할 때 만드는 무작위 값. 사람을 알아보는 값이 아니다 */
  installId: string;
}

export interface CollectQueue {
  events: CollectEvent[];
  /** 마지막으로 보내지 못한 이유. 보내면 지운다 */
  error?: CollectError;
  /** 마지막으로 보낸 시각(ms) */
  sentAt?: number;
  /** 서버가 형식이 틀렸다며 받지 않은 사건 수(연결한 뒤 누적). 다시 보내도 같으므로 대기열에서는 지운다 */
  refused?: number;
}

/** outdated: 서버가 판정을 모르는 옛 버전이라 판정만 쌓아 두었다 */
export type CollectError =
  'unauthorized' | 'unreachable' | 'server' | 'rate_limited' | 'outdated';

export const SETTINGS_KEY = 'pinproof.collect';
export const QUEUE_KEY = 'pinproof.collectQueue';

/** chrome.storage.local 가운데 쓰는 부분. 시험에서는 메모리로 바꾼다 */
export interface KeyValueStore {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

const localStore = (): KeyValueStore => chrome.storage.local;

export const EMPTY_SETTINGS: CollectSettings = {
  host: '',
  token: '',
  enabled: false,
  installId: '',
};

export async function readSettings(
  store: KeyValueStore = localStore(),
): Promise<CollectSettings> {
  const v = (await store.get(SETTINGS_KEY))[SETTINGS_KEY] as
    Partial<CollectSettings> | undefined;
  return { ...EMPTY_SETTINGS, ...v };
}

export async function writeSettings(
  next: CollectSettings,
  store: KeyValueStore = localStore(),
): Promise<void> {
  await store.set({ [SETTINGS_KEY]: next });
}

export async function readQueue(
  store: KeyValueStore = localStore(),
): Promise<CollectQueue> {
  const v = (await store.get(QUEUE_KEY))[QUEUE_KEY] as CollectQueue | undefined;
  return { events: [], ...v };
}

async function writeQueue(
  q: CollectQueue,
  store: KeyValueStore,
): Promise<void> {
  await store.set({ [QUEUE_KEY]: q });
}

/** 사건을 대기열 끝에 넣는다. 넘치면 오래된 것부터 버린다 */
export async function enqueue(
  events: CollectEvent[],
  store: KeyValueStore = localStore(),
): Promise<CollectQueue> {
  const q = await readQueue(store);
  const next = { ...q, events: [...q.events, ...events].slice(-MAX_QUEUE) };
  await writeQueue(next, store);
  return next;
}

/** 대기열을 비운다(연결을 끊을 때) */
export async function clearQueue(
  store: KeyValueStore = localStore(),
): Promise<void> {
  await writeQueue({ events: [] }, store);
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * 이 파일에서 네트워크로 나가는 유일한 자리. 사용자가 연결한 자기 PINProof 서버 주소로만 부른다.
 * 로컬 퍼스트 검사(.github/scripts/check-local-first.mjs)의 허용 목록에 이유와 함께 올라 있다
 */
const toServer: Fetch = (url, init) => fetch(url, init);

/**
 * 서버 확인: /health 로 PINProof 서버인지, 빈 사건 묶음으로 토큰이 맞는지 본다.
 * 사건을 저장하지 않는다
 */
export async function checkConnection(
  host: string,
  token: string,
  doFetch: Fetch = toServer,
): Promise<
  | { ok: true; version: string }
  | {
      ok: false;
      error: 'unreachable' | 'not_pinproof' | 'unauthorized' | 'server';
    }
> {
  let version = '';
  try {
    const health = await doFetch(`${host}/health`, { cache: 'no-store' });
    const body = (await health.json().catch(() => null)) as {
      ok?: unknown;
      version?: unknown;
    } | null;
    if (!health.ok || body?.ok !== true || typeof body.version !== 'string')
      return { ok: false, error: 'not_pinproof' };
    version = body.version;
  } catch {
    return { ok: false, error: 'unreachable' };
  }
  try {
    const res = await postEvents(host, token, [], doFetch);
    if (res.status === 401) return { ok: false, error: 'unauthorized' };
    if (!res.ok) return { ok: false, error: 'server' };
  } catch {
    return { ok: false, error: 'unreachable' };
  }
  return { ok: true, version };
}

/** 서버가 판정을 받는 버전인지. 닿지 않으면 던진다 */
async function takesVerdicts(host: string, doFetch: Fetch): Promise<boolean> {
  const body = (await (
    await doFetch(`${host}/health`, { cache: 'no-store' })
  )
    .json()
    .catch(() => null)) as { schema?: unknown } | null;
  return typeof body?.schema === 'number' && body.schema >= VERDICT_SCHEMA;
}

function postEvents(
  host: string,
  token: string,
  events: CollectEvent[],
  doFetch: Fetch,
) {
  return doFetch(`${host}/v1/events`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ events }),
    cache: 'no-store',
  });
}

let flushing: Promise<CollectQueue> | null = null;

/**
 * 대기열을 서버로 보낸다. 받은 사건(저장 · 중복 · 형식이 틀려 거절)은 대기열에서 지우고,
 * 서버가 꺼졌거나 바쁘면 남겨 두었다가 다음에 다시 보낸다. 옛 서버면 넘김만 보내고 판정은 남겨 둔다. 동시에 두 번 돌지 않는다.
 */
export function flushQueue(
  settings: CollectSettings,
  store: KeyValueStore = localStore(),
  doFetch: Fetch = toServer,
): Promise<CollectQueue> {
  if (flushing) return flushing;
  flushing = flush(settings, store, doFetch).finally(() => {
    flushing = null;
  });
  return flushing;
}

async function flush(
  settings: CollectSettings,
  store: KeyValueStore,
  doFetch: Fetch,
): Promise<CollectQueue> {
  let q = await readQueue(store);
  if (!settings.enabled || !settings.host || !settings.token) return q;
  let size = BATCH_SIZE;
  let verdicts: boolean | undefined; // 보내는 동안 판정이 들어올 수 있어, 판정을 처음 만났을 때 서버에 묻는다
  while (q.events.length) {
    if (verdicts === undefined && q.events.some((e) => e.type !== 'handoff')) {
      try {
        verdicts = await takesVerdicts(settings.host, doFetch);
      } catch {
        return save({ ...q, error: 'unreachable' });
      }
    }
    const batch = (
      verdicts ? q.events : q.events.filter((e) => e.type === 'handoff')
    ).slice(0, size);
    if (!batch.length) return save({ ...q, error: 'outdated' });
    let status: number;
    let refused = 0;
    try {
      const res = await postEvents(
        settings.host,
        settings.token,
        batch,
        doFetch,
      );
      status = res.status;
      if (status === 200)
        refused =
          (
            (await res.json().catch(() => null)) as {
              rejected?: unknown[];
            } | null
          )?.rejected?.length ?? 0;
    } catch {
      return save({ ...q, error: 'unreachable' });
    }
    if (status === 413) {
      // 묶음이 너무 크면 반씩 줄여 다시. 하나만으로도 크면 그 사건은 버린다(다시 보내도 같다)
      if (size > 1) {
        size = Math.max(1, Math.floor(batch.length / 2));
        continue;
      }
    } else if (status === 401) {
      return save({ ...q, error: 'unauthorized' });
    } else if (status === 429) {
      return save({ ...q, error: 'rate_limited' });
    } else if (status >= 500 || status === 0) {
      return save({ ...q, error: 'server' });
    } else if (status !== 200 && status !== 400) {
      return save({ ...q, error: 'server' });
    }
    // 200: 받음(저장 · 중복 · 사건별 거절 포함). 400 · 413(하나): 다시 보내도 같으므로 버린다
    if (status !== 200) refused = batch.length;
    const done = new Set(batch.map((e) => e.id));
    const current = await readQueue(store); // 보내는 동안 새로 들어온 사건을 지우지 않게 다시 읽는다
    const total = (current.refused ?? 0) + refused;
    q = await save({
      events: current.events.filter((e) => !done.has(e.id)),
      sentAt: Date.now(),
      ...(total ? { refused: total } : {}),
    });
  }
  return q;

  async function save(next: CollectQueue) {
    if (next.error) {
      // 보내는 동안 새로 들어온 사건을 잃지 않게 지금 대기열에 오류만 적는다
      const current = await readQueue(store);
      next = { ...current, error: next.error };
    }
    await writeQueue(next, store);
    return next;
  }
}

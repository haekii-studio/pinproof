/**
 * 사용자가 연결한 자기 PINProof 서버에서 쌓인 넘김을 읽는다(GET 만).
 * 웹에서 네트워크로 나가는 유일한 자리이고, 로컬 퍼스트 검사(.github/scripts/check-local-first.mjs)의 허용 목록에 올라 있다.
 */
import type { AppliedRule, EvidenceKind } from '@pinproof/shared';

/** 넘김 하나. 형식의 정본은 apps/server/src/mcp.mjs 의 toEvent */
export interface Handoff {
  id: string;
  uid: string;
  /** 넘긴 시각(시간대가 붙은 ISO 8601) */
  at: string;
  memo: string;
  expected: string | null;
  kind: EvidenceKind;
  category: string | null;
  target: { text: string | null; tag: string | null } | null;
  previousRejection: { type: string | null; memo: string | null } | null;
  env: 'local' | 'deployed' | null;
  via: string | null;
  agent: string | null;
  /** 이 넘김을 사람이 검수한 결과. 아직이거나 판정을 모르는 옛 서버면 없다 */
  verdict?: {
    result: 'approved' | 'rejected';
    at: string;
    rejection: { type: string | null; memo: string | null } | null;
    cause?: string | null;
    /** 빈 배열은 쓴 규칙이 없음, null 은 기록 없음 */
    rules?: AppliedRule[] | null;
  } | null;
}

export interface ServerConnection {
  host: string;
  token: string;
}

export type ServerErrorCode =
  | 'unreachable'
  | 'origin'
  | 'unauthorized'
  | 'rate_limited'
  | 'not_pinproof'
  | 'server';

export class ServerError extends Error {
  constructor(readonly code: ServerErrorCode) {
    super(code);
    this.name = 'ServerError';
  }
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
const toServer: Fetch = (url, init) => fetch(url, init);

/** 한 번에 읽는 수. apps/server/src/server.mjs 의 MAX_PAGE 이하 */
const PAGE_SIZE = 500;

/** 쌓인 넘김을 모두 읽는다. 읽는 동안 새로 쌓여 쪽이 밀려도 같은 사건은 한 번만 담는다 */
export async function readHandoffs(
  connection: ServerConnection,
  doFetch: Fetch = toServer,
): Promise<Handoff[]> {
  const found = new Map<string, Handoff>();
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = await readPage(connection, offset, doFetch);
    for (const event of page.events) found.set(event.id, event);
    if (page.events.length === 0 || offset + page.events.length >= page.total)
      return [...found.values()];
  }
}

async function readPage(
  { host, token }: ServerConnection,
  offset: number,
  doFetch: Fetch,
) {
  let res: Response;
  try {
    res = await doFetch(
      `${host}/v1/events?limit=${PAGE_SIZE}&offset=${offset}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      },
    );
  } catch {
    throw new ServerError(
      (await isAlive(host, doFetch)) ? 'origin' : 'unreachable',
    );
  }
  if (res.status === 401) throw new ServerError('unauthorized');
  if (res.status === 429) throw new ServerError('rate_limited');
  if (res.status >= 500) throw new ServerError('server');
  const body = (await res.json().catch(() => null)) as {
    total?: unknown;
    events?: unknown;
  } | null;
  if (
    !res.ok ||
    typeof body?.total !== 'number' ||
    !Array.isArray(body.events)
  ) {
    throw new ServerError('not_pinproof');
  }
  return { total: body.total, events: body.events as Handoff[] };
}

/** 브라우저는 꺼진 서버와 CORS 로 막힌 서버를 구별해 주지 않으므로, 응답을 읽지 않는 요청으로 켜져 있는지만 본다 */
async function isAlive(host: string, doFetch: Fetch): Promise<boolean> {
  try {
    await doFetch(`${host}/health`, { mode: 'no-cors', cache: 'no-store' });
    return true;
  } catch {
    return false;
  }
}

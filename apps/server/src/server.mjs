// PINProof 서버의 HTTP 처리. 확장프로그램이 넘길 때와 검수할 때 보낸 사건을 받아 DB 에 쌓는다.
// 경로와 응답 형식은 docs/architecture/server.md 에 있다.

import { createServer as createHttpServer } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { normalizeEvent, MAX_EVENTS_PER_REQUEST } from './fields.mjs';
import { createLimiter } from './rate-limit.mjs';
import { SCHEMA_VERSION } from './db.mjs';
import { createMcp, toEvent, DEFAULT_LIMIT, MAX_LIMIT, PROTOCOL_VERSIONS } from './mcp.mjs';
import { loadArchive } from './archive.mjs';
import { BRAND } from '../../../packages/shared/src/brand.mjs';

export const DEFAULT_LIMITS = {
  /** 요청 본문 상한(바이트) */
  maxBodyBytes: 1024 * 1024,
  /** 주소 하나가 창 안에 보낼 수 있는 요청 수 */
  requestsPerAddress: 120,
  /** 설치 id 하나가 창 안에 보낼 수 있는 사건 수 */
  eventsPerInstall: 600,
  windowMs: 60_000,
};

/** 목록(GET /v1/events) 한 쪽의 최대 사건 수. 웹이 전체를 읽을 때 요청 제한에 걸리지 않게 MCP 의 상한보다 크다 */
export const MAX_PAGE = 500;

/** 토큰을 가지고 목록을 읽을 수 있는 웹 출처의 기본값: 같은 컴퓨터에서 켠 PINProof Archive(apps/web/package.json 의 포트) */
export const DEFAULT_WEB_ORIGINS = ['http://localhost:4420', 'http://127.0.0.1:4420'];

/**
 * @typedef {object} AppOptions
 * @property {import('./db.mjs').Store} store
 * @property {string} token
 * @property {string} version
 * @property {Partial<typeof DEFAULT_LIMITS>} [limits]
 * @property {boolean} [trustProxy] 앞에 리버스 프록시가 있으면 X-Forwarded-For 의 첫 주소를 쓴다
 * @property {string[]} [webOrigins] 목록 읽기(GET)를 허용할 웹 출처
 * @property {string} [archiveDir] PINProof Archive 의 빌드 결과 폴더. 없으면 apps/web/dist
 * @property {() => number} [now]
 * @property {(line: string) => void} [log]
 */

/** @param {AppOptions} options */
export function createApp({ store, token, version, limits = {}, trustProxy = false, webOrigins = DEFAULT_WEB_ORIGINS, archiveDir, now = Date.now, log = () => {} }) {
  const l = { ...DEFAULT_LIMITS, ...limits };
  const byAddress = createLimiter({ limit: l.requestsPerAddress, windowMs: l.windowMs, now });
  const byInstall = createLimiter({ limit: l.eventsPerInstall, windowMs: l.windowMs, now });
  const tokenHash = sha256(token);
  const mcp = createMcp({ store, version, name: `${BRAND} 서버`, now });
  const archive = loadArchive(archiveDir);

  /** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res */
  async function handle(req, res) {
    cors(req, res, webOrigins);
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (req.method === 'OPTIONS') return send(res, 204);
    if (path === '/health' && req.method === 'GET') {
      return send(res, 200, { ok: true, version, schema: SCHEMA_VERSION });
    }

    // PINProof Archive 의 파일. 데이터가 없어 토큰 없이 준다
    const page = archive(path);
    if (page && req.method === 'GET') {
      res.writeHead(page.status, { ...page.headers, 'Content-Length': page.body.length, 'X-Content-Type-Options': 'nosniff' });
      return void res.end(page.body);
    }

    const address = clientAddress(req);
    const limited = byAddress.check(address);
    if (!limited.ok) return tooMany(res, limited.retryAfter);
    byAddress.take(address);

    if (!authorized(req)) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      return send(res, 401, { error: 'unauthorized' });
    }

    if (path === '/mcp') {
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST');
      return receiveMcp(req, res);
    }
    if (path === '/v1/events') {
      if (req.method === 'GET') return listEvents(url.searchParams, res);
      if (req.method !== 'POST') return methodNotAllowed(res, 'GET, POST');
      return receiveEvents(req, res);
    }
    const install = /^\/v1\/installs\/([^/]+)$/.exec(path);
    if (install) {
      if (req.method !== 'DELETE') return methodNotAllowed(res, 'DELETE');
      const id = decodeURIComponent(install[1]).toLowerCase();
      if (!/^[0-9a-f-]{36}$/.test(id)) return send(res, 400, { error: 'invalid_install_id' });
      const deleted = store.deleteInstall(id);
      log(`설치 ${id} 의 사건 ${deleted}건을 지웠습니다`);
      return send(res, 200, { deleted });
    }
    return send(res, 404, { error: 'not_found' });
  }

  /**
   * JSON 본문을 읽는다. 형식 · 크기가 틀리면 응답을 보내고 undefined 를 돌려준다.
   * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res
   * @param {unknown} invalidJson JSON 이 아닐 때 보낼 본문
   */
  async function readJson(req, res, invalidJson) {
    const type = String(req.headers['content-type'] ?? '');
    if (!/^application\/json\b/i.test(type)) return void send(res, 415, { error: 'unsupported_media_type' });
    const declared = Number(req.headers['content-length'] ?? 0);
    if (declared > l.maxBodyBytes) return void tooLarge(req, res);
    const body = await readBody(req, l.maxBodyBytes);
    if (body === null) return void tooLarge(req, res);
    try {
      return { value: /** @type {unknown} */ (JSON.parse(body)) };
    } catch {
      return void send(res, 400, invalidJson);
    }
  }

  /**
   * MCP 메시지 하나를 받아 답한다(Streamable HTTP, 상태 없음).
   * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res
   */
  async function receiveMcp(req, res) {
    // 브라우저 페이지가 사내 주소의 MCP 를 부르지 못하게 출처가 붙은 요청은 받지 않는다(DNS 리바인딩 막기)
    if (req.headers.origin) return send(res, 403, { error: 'origin_not_allowed' });
    const protocol = req.headers['mcp-protocol-version'];
    if (typeof protocol === 'string' && !PROTOCOL_VERSIONS.includes(protocol)) {
      return send(res, 400, { error: 'unsupported_protocol_version', supported: PROTOCOL_VERSIONS });
    }
    const read = await readJson(req, res, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    if (!read) return;
    const reply = mcp.handle(read.value);
    if (reply === null) return send(res, 202);
    return send(res, 200, reply);
  }

  /**
   * PINProof Archive 가 읽는 사건 한 쪽(새것부터)과 고를 수 있는 카테고리
   * @param {URLSearchParams} params @param {import('node:http').ServerResponse} res
   */
  function listEvents(params, res) {
    const limit = Number(params.get('limit') ?? DEFAULT_LIMIT);
    const offset = Number(params.get('offset') ?? 0);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_PAGE || !Number.isSafeInteger(offset) || offset < 0) {
      return send(res, 400, { error: 'invalid_page', max: MAX_PAGE });
    }
    const query = params.get('query') || undefined;
    const category = params.get('category') || undefined;
    const { total, events } = store.listEvents({ query, category, limit, offset });
    const categories = store.countEvents('category', { limit: MAX_LIMIT }).flatMap((g) => (g.value ? [g.value] : []));
    return send(res, 200, { total, offset, events: events.map(toEvent), categories });
  }

  /** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res */
  async function receiveEvents(req, res) {
    const read = await readJson(req, res, { error: 'invalid_json' });
    if (!read) return;
    const parsed = read.value;
    const events = parsed && typeof parsed === 'object' ? /** @type {{ events?: unknown }} */ (parsed).events : undefined;
    if (!Array.isArray(events)) return send(res, 400, { error: 'invalid_body' });
    if (events.length > MAX_EVENTS_PER_REQUEST) {
      return send(res, 413, { error: 'too_many_events', max: MAX_EVENTS_PER_REQUEST });
    }

    /** @type {import('./fields.mjs').StoredEvent[]} */
    const valid = [];
    /** @type {{ index: number, id?: string, reason: string }[]} */
    const rejected = [];
    events.forEach((raw, index) => {
      const r = normalizeEvent(raw);
      if (r.ok) valid.push(r.event);
      else rejected.push({ index, ...(typeof raw?.id === 'string' ? { id: raw.id } : {}), reason: r.reason });
    });

    /** @type {Map<string, number>} */
    const perInstall = new Map();
    for (const e of valid) perInstall.set(e.installId, (perInstall.get(e.installId) ?? 0) + 1);
    for (const [id, n] of perInstall) {
      const r = byInstall.check(id, n);
      if (!r.ok) return tooMany(res, r.retryAfter);
    }
    for (const [id, n] of perInstall) byInstall.take(id, n);

    const { accepted, duplicate } = valid.length
      ? store.insertEvents(valid, new Date(now()).toISOString())
      : { accepted: 0, duplicate: 0 };
    return send(res, 200, { accepted, duplicate, rejected });
  }

  /** @param {import('node:http').IncomingMessage} req */
  function authorized(req) {
    const header = String(req.headers.authorization ?? '');
    const m = /^Bearer\s+(.+)$/i.exec(header);
    if (!m) return false;
    return timingSafeEqual(sha256(m[1].trim()), tokenHash);
  }

  /** @param {import('node:http').IncomingMessage} req */
  function clientAddress(req) {
    if (trustProxy) {
      const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim();
      if (forwarded) return forwarded;
    }
    return req.socket.remoteAddress ?? 'unknown';
  }

  /** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res */
  function tooLarge(req, res) {
    res.setHeader('Connection', 'close');
    send(res, 413, { error: 'body_too_large', max: l.maxBodyBytes });
    req.resume();
  }

  return handle;
}

/** @param {AppOptions & { onError?: (err: unknown) => void }} options */
export function createServer(options) {
  const handle = createApp(options);
  const onError = options.onError ?? ((err) => console.error(err));
  return createHttpServer((req, res) => {
    handle(req, res).catch((err) => {
      onError(err);
      if (!res.headersSent) send(res, 500, { error: 'internal' });
      else res.end();
    });
  });
}

/**
 * 본문을 읽는다. 상한을 넘으면 null
 * @param {import('node:http').IncomingMessage} req
 * @param {number} max
 * @returns {Promise<string | null>}
 */
function readBody(req, max) {
  return new Promise((resolve, reject) => {
    /** @type {Buffer[]} */
    const chunks = [];
    let size = 0;
    let over = false;
    req.on('data', (/** @type {Buffer} */ chunk) => {
      if (over) return;
      size += chunk.length;
      if (size > max) {
        over = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(over ? null : Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/**
 * 확장프로그램 화면에는 모두, 정해 둔 웹 출처(PINProof Archive)에는 읽기(GET)만 허용한다.
 * 서비스 워커는 호스트 권한으로 CORS 없이도 부를 수 있다.
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res
 * @param {string[]} webOrigins
 */
function cors(req, res, webOrigins) {
  const origin = String(req.headers.origin ?? '');
  const extension = /^chrome-extension:\/\/[a-p]{32}$/.test(origin);
  if (!extension && !webOrigins.includes(origin)) return;
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', extension ? 'GET, POST, DELETE, OPTIONS' : 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Max-Age', '600');
}

/** @param {import('node:http').ServerResponse} res @param {number} retryAfter */
function tooMany(res, retryAfter) {
  res.setHeader('Retry-After', String(retryAfter));
  send(res, 429, { error: 'rate_limited', retryAfter });
}

/** @param {import('node:http').ServerResponse} res @param {string} allow */
function methodNotAllowed(res, allow) {
  res.setHeader('Allow', allow);
  send(res, 405, { error: 'method_not_allowed' });
}

/** @param {import('node:http').ServerResponse} res @param {number} status @param {unknown} [body] */
function send(res, status, body) {
  if (body === undefined) {
    res.writeHead(status);
    res.end();
    return;
  }
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(text);
}

/** @param {string} s */
function sha256(s) {
  return createHash('sha256').update(s).digest();
}

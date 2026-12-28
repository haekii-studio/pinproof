import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SERVED_META } from '../src/archive.mjs';
import { openDb } from '../src/db.mjs';
import { createServer } from '../src/server.mjs';
import { handoff } from './helpers.mjs';

const TOKEN = 'test-token-0123456789abcdef';

/** 서버를 띄워 fn 을 부르고 끈다 */
async function withServer(fn, options = {}) {
  const store = openDb(':memory:');
  let clock = Date.parse('2026-12-20T01:00:00Z');
  const server = createServer({ store, token: TOKEN, version: '0.1.0', now: () => clock, onError: () => {}, ...options });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
  const call = (path, { method = 'GET', body, token = TOKEN, headers = {} } = {}) =>
    fetch(base + path, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
  try {
    await fn({ call, store, tick: (ms) => (clock += ms) });
  } finally {
    await new Promise((r) => server.close(r));
    store.close();
  }
}

test('/health 는 토큰 없이 버전을 알려 준다', () =>
  withServer(async ({ call }) => {
    const res = await call('/health', { token: '' });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, version: '0.1.0', schema: 1 });
  }));

test('토큰이 없거나 틀리면 받지 않는다', () =>
  withServer(async ({ call, store }) => {
    for (const token of ['', 'wrong']) {
      const res = await call('/v1/events', { method: 'POST', body: { events: [handoff()] }, token });
      assert.equal(res.status, 401);
      assert.equal(res.headers.get('www-authenticate'), 'Bearer');
    }
    assert.equal(store.count(), 0);
  }));

test('넘김 사건을 받아 쌓고, 재시도로 같은 사건이 다시 오면 하나만 남긴다', () =>
  withServer(async ({ call, store }) => {
    const events = [handoff(), handoff()];
    let res = await call('/v1/events', { method: 'POST', body: { events } });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { accepted: 2, duplicate: 0, rejected: [] });
    res = await call('/v1/events', { method: 'POST', body: { events } });
    assert.deepEqual(await res.json(), { accepted: 0, duplicate: 2, rejected: [] });
    assert.equal(store.count(), 2);
    const row = store.db.prepare('SELECT received_at, memo FROM events WHERE id = ?').get(events[0].id);
    assert.equal(row.received_at, '2026-12-20T01:00:00.000Z');
    assert.equal(row.memo, events[0].memo);
  }));

test('잘못된 사건만 빼고 나머지는 받는다', () =>
  withServer(async ({ call, store }) => {
    const bad = handoff({ kind: 'video' });
    const res = await call('/v1/events', { method: 'POST', body: { events: [handoff(), bad] } });
    assert.deepEqual(await res.json(), { accepted: 1, duplicate: 0, rejected: [{ index: 1, id: bad.id, reason: 'invalid_kind' }] });
    assert.equal(store.count(), 1);
  }));

test('형식이 틀린 요청은 받지 않는다', () =>
  withServer(async ({ call }) => {
    assert.equal((await call('/v1/events', { method: 'POST', body: '{' })).status, 400);
    assert.equal((await call('/v1/events', { method: 'POST', body: { items: [] } })).status, 400);
    assert.equal((await call('/v1/events', { method: 'POST', body: 'x', headers: { 'Content-Type': 'text/plain' } })).status, 415);
    assert.equal((await call('/v1/events', { method: 'POST', body: { events: Array.from({ length: 101 }, () => handoff()) } })).status, 413);
    assert.equal((await call('/v1/events', { method: 'PUT' })).status, 405);
    assert.equal((await call('/v1/nothing')).status, 404);
  }));

test('본문이 상한을 넘으면 받지 않는다', () =>
  withServer(
    async ({ call, store }) => {
      const res = await call('/v1/events', { method: 'POST', body: { events: [handoff({ memo: 'a'.repeat(5000) })] } });
      assert.equal(res.status, 413);
      assert.equal(store.count(), 0);
    },
    { limits: { maxBodyBytes: 2000 } },
  ));

test('주소별 요청 수를 넘으면 잠시 막고, 창이 지나면 다시 받는다', () =>
  withServer(
    async ({ call, tick }) => {
      assert.equal((await call('/v1/events', { method: 'POST', body: { events: [] } })).status, 200);
      assert.equal((await call('/v1/events', { method: 'POST', body: { events: [] }, token: 'wrong' })).status, 401);
      const res = await call('/v1/events', { method: 'POST', body: { events: [] } });
      assert.equal(res.status, 429);
      assert.equal(res.headers.get('retry-after'), '60');
      tick(60_000);
      assert.equal((await call('/v1/events', { method: 'POST', body: { events: [] } })).status, 200);
    },
    { limits: { requestsPerAddress: 2 } },
  ));

test('설치 id 별 사건 수를 넘으면 요청 전체를 막는다(다시 보내면 받음)', () =>
  withServer(
    async ({ call, store, tick }) => {
      assert.equal((await call('/v1/events', { method: 'POST', body: { events: [handoff(), handoff()] } })).status, 200);
      const later = [handoff(), handoff()];
      assert.equal((await call('/v1/events', { method: 'POST', body: { events: later } })).status, 429);
      assert.equal(store.count(), 2);
      tick(60_000);
      assert.equal((await call('/v1/events', { method: 'POST', body: { events: later } })).status, 200);
      assert.equal(store.count(), 4);
    },
    { limits: { eventsPerInstall: 3 } },
  ));

test('설치 id 로 보낸 사건을 지운다', () =>
  withServer(async ({ call, store }) => {
    const mine = handoff();
    await call('/v1/events', { method: 'POST', body: { events: [mine, handoff({ installId: '99999999-2222-4333-8444-555555555555' })] } });
    const res = await call(`/v1/installs/${mine.installId}`, { method: 'DELETE' });
    assert.deepEqual(await res.json(), { deleted: 1 });
    assert.equal(store.count(), 1);
    assert.equal((await call('/v1/installs/abc', { method: 'DELETE' })).status, 400);
    assert.equal((await call(`/v1/installs/${mine.installId}`, { method: 'DELETE', token: '' })).status, 401);
  }));

test('확장프로그램과 정해 둔 웹 출처에만 CORS 를 열고, 웹에는 읽기만 허용한다', () =>
  withServer(async ({ call }) => {
    const ext = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
    const ok = await call('/v1/events', { method: 'OPTIONS', token: '', headers: { Origin: ext } });
    assert.equal(ok.status, 204);
    assert.equal(ok.headers.get('access-control-allow-origin'), ext);
    const web = await call('/v1/events', { method: 'OPTIONS', token: '', headers: { Origin: 'https://evil.example' } });
    assert.equal(web.headers.get('access-control-allow-origin'), null);

    const archive = { Origin: 'http://localhost:4420' };
    const preflight = await call('/v1/events', { method: 'OPTIONS', token: '', headers: archive });
    assert.equal(preflight.headers.get('access-control-allow-origin'), archive.Origin);
    assert.equal(preflight.headers.get('access-control-allow-methods'), 'GET, OPTIONS');
    assert.equal((await call('/v1/events', { headers: archive })).status, 200);
    // 출처가 맞아도 토큰은 있어야 하고, 화면이 이유를 알 수 있게 응답은 읽힌다
    const denied = await call('/v1/events', { token: '', headers: archive });
    assert.equal(denied.status, 401);
    assert.equal(denied.headers.get('access-control-allow-origin'), archive.Origin);
  }));

test('Archive 화면은 토큰 없이 열리지만 데이터는 없고, 같은 서버만 부른다', () => {
  const archiveDir = mkdtempSync(join(tmpdir(), 'pinproof-archive-'));
  mkdirSync(join(archiveDir, 'assets'));
  writeFileSync(join(archiveDir, 'index.html'), '<html><head></head><body></body></html>');
  writeFileSync(join(archiveDir, 'assets/app.js'), 'export {}');
  return withServer(
    async ({ call }) => {
      await call('/v1/events', { method: 'POST', body: { events: [handoff({ memo: '비밀 메모' })] } });
      const res = await call('/', { token: '' });
      assert.equal(res.status, 200);
      assert.equal(new URL(res.url).pathname, '/archive');
      assert.match(res.headers.get('content-type') ?? '', /text\/html/);
      const csp = res.headers.get('content-security-policy') ?? '';
      assert.match(csp, /connect-src 'self'/);
      assert.match(csp, /frame-ancestors 'none'/);
      const html = await res.text();
      assert.ok(!html.includes('비밀 메모') && html.includes(SERVED_META));
      const script = await call('/assets/app.js', { token: '' });
      assert.equal(script.status, 200);
      assert.match(script.headers.get('content-type') ?? '', /javascript/);
      assert.equal((await call('/assets/..%2Findex.html')).status, 404);
    },
    { archiveDir },
  ).finally(() => rmSync(archiveDir, { recursive: true }));
});

test('Archive 를 빌드하지 않았으면 방법을 알려 주고, 받는 일은 그대로 한다', () =>
  withServer(
    async ({ call }) => {
      const res = await call('/archive', { token: '' });
      assert.equal(res.status, 503);
      assert.match(await res.text(), /build:web/);
      assert.equal((await call('/v1/events')).status, 200);
    },
    { archiveDir: join(tmpdir(), 'pinproof-archive-none') },
  ));

test('목록은 토큰이 있어야 읽고, 새것부터 거르고 쪽을 나눈다', () =>
  withServer(async ({ call, tick }) => {
    await call('/v1/events', { method: 'POST', body: { events: [handoff({ memo: '첫째', category: '화면' })] } });
    tick(1000);
    await call('/v1/events', { method: 'POST', body: { events: [handoff({ memo: '둘째', category: '데이터' })] } });
    assert.equal((await call('/v1/events', { token: '' })).status, 401);
    const all = await (await call('/v1/events')).json();
    assert.equal(all.total, 2);
    assert.deepEqual(all.events.map((e) => e.memo), ['둘째', '첫째']);
    assert.deepEqual(all.categories.sort(), ['데이터', '화면']);
    const second = await (await call('/v1/events?limit=1&offset=1')).json();
    assert.deepEqual([second.total, second.events.map((e) => e.memo)], [2, ['첫째']]);
    const found = await (await call(`/v1/events?${new URLSearchParams({ query: '둘', category: '데이터' })}`)).json();
    assert.equal(found.total, 1);
    for (const q of ['limit=0', 'limit=501', 'limit=a', 'offset=-1']) assert.equal((await call(`/v1/events?${q}`)).status, 400);
  }));

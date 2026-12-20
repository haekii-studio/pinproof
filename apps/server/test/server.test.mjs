import { test } from 'node:test';
import assert from 'node:assert/strict';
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
    assert.equal((await call('/v1/events')).status, 405);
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

test('확장프로그램 출처에만 CORS 를 연다', () =>
  withServer(async ({ call }) => {
    const ext = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
    const ok = await call('/v1/events', { method: 'OPTIONS', token: '', headers: { Origin: ext } });
    assert.equal(ok.status, 204);
    assert.equal(ok.headers.get('access-control-allow-origin'), ext);
    const web = await call('/v1/events', { method: 'OPTIONS', token: '', headers: { Origin: 'https://evil.example' } });
    assert.equal(web.headers.get('access-control-allow-origin'), null);
  }));

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDb } from '../src/db.mjs';
import { createServer } from '../src/server.mjs';
import { normalizeEvent } from '../src/fields.mjs';
import { createMcp, TOOLS } from '../src/mcp.mjs';
import { handoff } from './helpers.mjs';

const TOKEN = 'test-token-0123456789abcdef';
const stored = (o) => /** @type {any} */ (normalizeEvent(handoff(o))).event;

/** 반려 뒤 다시 넘긴 항목 하나와 다른 항목 둘을 넣은 DB */
function seeded() {
  const store = openDb(':memory:');
  const uid = `${Date.now().toString(36)}-abc123`;
  store.insertEvents([stored({ uid, memo: '합계가 목록과 안 맞음', at: '2026-12-01T10:00:00+09:00' })], '2026-12-01T01:00:00.000Z');
  store.insertEvents(
    [stored({ uid, memo: '합계가 아직도 안 맞음', at: '2026-12-02T10:00:00+09:00', previousRejection: { type: 'unchanged', memo: '삭제 행이 그대로 더해짐' } })],
    '2026-12-02T01:00:00.000Z',
  );
  store.insertEvents([stored({ kind: 'region', category: '레이아웃', memo: '버튼 글자가 잘림 100%_done', via: 'copy' })], '2026-12-03T01:00:00.000Z');
  store.insertEvents([stored({ category: '레이아웃', memo: '다크 모드에서 테두리가 안 보임', env: 'deployed' })], '2026-12-04T01:00:00.000Z');
  return { store, uid };
}

const call = (mcp, name, args) => mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }).result;

test('initialize 는 요청한 버전을 따르고 도구 기능을 알린다', () => {
  const mcp = createMcp({ store: openDb(':memory:'), version: '0.1.0', name: 'PINProof 서버' });
  const r = mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  assert.equal(r.result.protocolVersion, '2025-06-18');
  assert.deepEqual(r.result.capabilities, { tools: { listChanged: false } });
  const unknown = mcp.handle({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } });
  assert.equal(unknown.result.protocolVersion, '2025-11-25');
  assert.equal(mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
});

test('쓰는 도구는 record_fix 하나이고 나머지는 읽기 전용이다', () => {
  const mcp = createMcp({ store: openDb(':memory:'), version: '0.1.0', name: 'x' });
  const { tools } = mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }).result;
  assert.deepEqual(tools.map((t) => t.name), ['list_handoffs', 'get_item', 'count_handoffs', 'record_fix', 'list_fixes']);
  for (const t of tools) assert.equal(t.annotations.readOnlyHint, t.name !== 'record_fix');
  assert.equal(tools.find((t) => t.name === 'record_fix').annotations.destructiveHint, false);
});

test('list_handoffs: 새것부터, 낱말 · 조건으로 거르고 쪽을 나눈다', () => {
  const { store } = seeded();
  const mcp = createMcp({ store, version: '0.1.0', name: 'x' });
  const all = call(mcp, 'list_handoffs', {}).structuredContent;
  assert.equal(all.total, 4);
  assert.equal(all.events[0].memo, '다크 모드에서 테두리가 안 보임');
  assert.equal(call(mcp, 'list_handoffs', { query: '안 맞음' }).structuredContent.total, 2);
  assert.equal(call(mcp, 'list_handoffs', { query: '삭제 행' }).structuredContent.total, 1, '반려 메모도 찾음');
  assert.equal(call(mcp, 'list_handoffs', { query: '%_' }).structuredContent.total, 1, '% · _ 는 글자 그대로');
  assert.equal(call(mcp, 'list_handoffs', { category: '레이아웃', env: 'deployed' }).structuredContent.total, 1);
  assert.equal(call(mcp, 'list_handoffs', { rejection_type: 'any' }).structuredContent.total, 1);
  assert.equal(call(mcp, 'list_handoffs', { rejection_type: 'none' }).structuredContent.total, 3);
  assert.equal(call(mcp, 'list_handoffs', { since: '2026-12-03' }).structuredContent.total, 2);
  const page = call(mcp, 'list_handoffs', { limit: 1, offset: 1 }).structuredContent;
  assert.equal(page.events.length, 1);
  assert.equal(page.events[0].memo, '버튼 글자가 잘림 100%_done');
});

test('get_item: 한 항목의 사건을 시간 순서로, 반려 이유와 함께', () => {
  const { store, uid } = seeded();
  const mcp = createMcp({ store, version: '0.1.0', name: 'x' });
  const { events } = call(mcp, 'get_item', { uid: uid.toUpperCase() }).structuredContent;
  assert.deepEqual(events.map((e) => e.memo), ['합계가 목록과 안 맞음', '합계가 아직도 안 맞음']);
  assert.equal(events[0].previousRejection, null);
  assert.deepEqual(events[1].previousRejection, { type: 'unchanged', memo: '삭제 행이 그대로 더해짐' });
  assert.deepEqual(events[1].target, { text: '합계 12,400원', tag: 'span' });
});

test('count_handoffs: 열로 묶어 많은 것부터 사건 수와 항목 수를 센다', () => {
  const { store } = seeded();
  const mcp = createMcp({ store, version: '0.1.0', name: 'x' });
  assert.deepEqual(call(mcp, 'count_handoffs', { group_by: 'category' }).structuredContent.groups, [
    { value: '데이터', count: 2, items: 1 },
    { value: '레이아웃', count: 2, items: 2 },
  ]);
  assert.deepEqual(call(mcp, 'count_handoffs', { group_by: 'day', kind: 'element' }).structuredContent.groups.map((g) => g.value).sort(), [
    '2026-12-01',
    '2026-12-02',
    '2026-12-20',
  ]);
});

test('틀린 인자는 도구 오류(isError)로, 모르는 도구 · 메서드는 JSON-RPC 오류로', () => {
  const mcp = createMcp({ store: openDb(':memory:'), version: '0.1.0', name: 'x' });
  for (const [name, args] of [
    ['list_handoffs', { limit: 0 }],
    ['list_handoffs', { kind: 'video' }],
    ['list_handoffs', { since: '어제' }],
    ['list_handoffs', { sql: 'DROP TABLE events' }],
    ['count_handoffs', { group_by: 'memo' }],
    ['get_item', {}],
  ]) {
    assert.equal(call(mcp, name, args).isError, true, `${name} ${JSON.stringify(args)}`);
  }
  assert.equal(mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'delete_all' } }).error.code, -32602);
  assert.equal(mcp.handle({ jsonrpc: '2.0', id: 1, method: 'resources/list' }).error.code, -32601);
  assert.equal(mcp.handle([{ jsonrpc: '2.0', id: 1, method: 'ping' }]).error.code, -32600);
});

test('도구 설명의 인자와 실제로 받는 인자가 같다', () => {
  for (const t of TOOLS) assert.equal(t.inputSchema.additionalProperties, false, t.name);
});

test('HTTP: POST /mcp 는 토큰이 필요하고, 알림은 202, 출처가 붙은 요청은 막는다', async () => {
  const { store } = seeded();
  const server = createServer({ store, token: TOKEN, version: '0.1.0', onError: () => {} });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}/mcp`;
  const post = (body, headers = {}) =>
    fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  try {
    const list = await post({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'count_handoffs', arguments: { group_by: 'kind' } } });
    assert.equal(list.status, 200);
    const json = await list.json();
    assert.equal(json.id, 7);
    assert.equal(json.result.structuredContent.groups[0].value, 'element');

    assert.equal((await post({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
    assert.equal((await post({ jsonrpc: '2.0', id: 1, method: 'ping' }, { Authorization: 'Bearer wrong' })).status, 401);
    assert.equal((await post({ jsonrpc: '2.0', id: 1, method: 'ping' }, { Origin: 'https://evil.example' })).status, 403);
    assert.equal((await post({ jsonrpc: '2.0', id: 1, method: 'ping' }, { 'MCP-Protocol-Version': '1999-01-01' })).status, 400);
    const bad = await post('{');
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error.code, -32700);
    assert.equal((await fetch(url, { headers: { Authorization: `Bearer ${TOKEN}` } })).status, 405);
  } finally {
    await new Promise((r) => server.close(r));
    store.close();
  }
});

// 검수 판정(승인 · 반려)을 받아 앞선 넘김에 잇고, MCP 로 읽고 세는지 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb } from '../src/db.mjs';
import { normalizeEvent, MAX_LENGTH, MAX_RULES } from '../src/fields.mjs';
import { createMcp } from '../src/mcp.mjs';
import { handoff, verdict } from './helpers.mjs';

const UID = 'mxvr6cns-b3lmlx';
const RECEIVED = '2026-12-20T03:00:00.000Z';
const REJECTED = { result: 'rejected', rejection: { type: 'changed-differently', memo: '색만 바뀜' } };
const ok = (raw) => {
  const r = normalizeEvent(raw);
  assert.equal(r.ok, true, JSON.stringify(r));
  return /** @type {any} */ (r).event;
};
/** 넘긴 뒤 반려, 다시 넘긴 뒤 승인 */
function seeded() {
  const store = openDb(':memory:');
  const first = handoff({ uid: UID, at: '2026-12-20T10:00:00+09:00' });
  const second = handoff({ uid: UID, at: '2026-12-20T12:00:00+09:00', previousRejection: REJECTED.rejection });
  const no = verdict({ at: '2026-12-20T11:00:00+09:00', ...REJECTED });
  const yes = verdict({ at: '2026-12-20T13:00:00+09:00' });
  store.insertEvents([first, no, second, yes].map(ok), RECEIVED);
  const mcp = createMcp({ store, version: '0', name: 'x' });
  const call = (name, args) => /** @type {any} */ (mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;
  return { store, first, second, no, yes, call };
}

test('정한 필드만 받고, 틀린 판정은 이유와 함께 거절한다', () => {
  const e = ok(verdict({ ...REJECTED, record: '- 원인: src/Total.tsx:12', url: 'http://corp.example/a' }));
  assert.deepEqual(Object.keys(e).sort(), ['at', 'cause', 'id', 'installId', 'rejectionMemo', 'rejectionType', 'result', 'rules', 'type', 'uid']);
  assert.deepEqual([ok(verdict({ rejection: REJECTED.rejection })).rejectionType], [null], '승인에 붙은 반려 이유는 버림');
  for (const [raw, reason] of [
    [verdict({ result: 'maybe' }), 'invalid_result'],
    [verdict({ result: 'rejected' }), 'invalid_rejection_type'],
    [verdict({ result: 'rejected', rejection: { type: '그대로임' } }), 'invalid_rejection_type'],
    [verdict({ result: 'rejected', rejection: { type: 'other', memo: 'x'.repeat(MAX_LENGTH.rejectionMemo + 1) } }), 'too_long_rejection_memo'],
    [verdict({ cause: 1 }), 'invalid_cause'],
    [verdict({ cause: 'x'.repeat(MAX_LENGTH.cause + 1) }), 'too_long_cause'],
    [verdict({ rules: 'fit v1' }), 'invalid_rules'],
    [verdict({ rules: [null] }), 'invalid_rules'],
    [verdict({ rules: [{ name: 'src/fit.md', version: 1 }] }), 'invalid_rules'],
    [verdict({ rules: [{ name: 'fit' }] }), 'invalid_rules'],
    [verdict({ rules: [{ name: 'fit', version: 1.5 }] }), 'invalid_rules'],
    [verdict({ rules: Array.from({ length: MAX_RULES + 1 }, () => ({ name: 'fit', version: 1 })) }), 'invalid_rules'],
    [verdict({ type: 'verdict_undone' }), 'invalid_verdict_id'],
  ]) assert.deepEqual(normalizeEvent(raw), { ok: false, reason });
});

test('판정은 그 앞의 마지막 넘김에 붙는다', () => {
  const { store, call, first, second } = seeded();
  const { events, verdicts } = call('get_item', { uid: UID }).structuredContent;
  assert.deepEqual(events.map((e) => e.verdict?.result), ['rejected', 'approved']);
  assert.deepEqual(events[0].verdict.rejection, REJECTED.rejection);
  assert.deepEqual(verdicts.map((v) => v.handoffId), [first.id, second.id]);
  store.close();
});

test('시간대가 달라도 시각으로 견주고, 넘김이 없는 판정은 넘김 없이 남는다', () => {
  const store = openDb(':memory:');
  const h = handoff({ uid: UID, at: '2026-12-20T10:00:00+09:00' });
  store.insertEvents([h, verdict({ at: '2026-12-20T01:30:00Z' }), verdict({ uid: 'none-0001' })].map(ok), RECEIVED);
  assert.equal(store.itemVerdicts(UID)[0].handoff_id, h.id);
  assert.equal(store.itemVerdicts('none-0001')[0].handoff_id, null);
  store.close();
});

test('되돌린 판정은 세지 않고, 같은 사건이 다시 와도 한 번만 반영한다', () => {
  const { store, call, yes } = seeded();
  const undo = ok(verdict({ type: 'verdict_undone', verdictId: yes.id }));
  assert.deepEqual(store.insertEvents([{ ...undo, installId: '99999999-2222-4333-8444-555555555555' }], RECEIVED), { accepted: 0, duplicate: 1 }, '다른 설치의 판정은 되돌리지 못함');
  assert.deepEqual(store.insertEvents([undo], RECEIVED), { accepted: 1, duplicate: 0 });
  assert.deepEqual(store.insertEvents([undo, ok(yes)], RECEIVED), { accepted: 0, duplicate: 2 });
  const { events, verdicts } = call('get_item', { uid: UID }).structuredContent;
  assert.equal(events[1].verdict, null);
  assert.equal(verdicts[1].undoneAt, undo.at);
  store.close();
});

test('MCP: 결과로 거르고 묶어 센다', () => {
  const { store, call, first } = seeded();
  assert.deepEqual(call('count_handoffs', { group_by: 'verdict' }).structuredContent.groups, [
    { value: 'approved', count: 1, items: 1 },
    { value: 'rejected', count: 1, items: 1 },
  ]);
  assert.deepEqual(call('count_handoffs', { group_by: 'category', verdict: 'rejected' }).structuredContent.groups, [{ value: '데이터', count: 1, items: 1 }]);
  assert.deepEqual(call('list_handoffs', { verdict_rejection_type: 'changed-differently' }).structuredContent.events.map((e) => e.id), [first.id]);
  assert.equal(call('list_handoffs', { query: '색만', verdict: 'rejected' }).structuredContent.total, 1, '이번 반려 메모도 찾음');
  assert.equal(call('list_handoffs', { verdict: 'none' }).structuredContent.total, 0);
  assert.equal(call('list_handoffs', { verdict: '승인' }).isError, true);
  store.close();
});

test('MCP: 판정에 붙은 원인을 읽고, 찾고, 있는 것만 거른다', () => {
  const store = openDb(':memory:');
  const cause = '삭제한 행을 합계에서 빼는 조건이 빠짐';
  const withCause = handoff({ uid: UID, at: '2026-12-20T10:00:00+09:00' });
  const without = handoff({ uid: 'none-0001', at: '2026-12-20T10:00:00+09:00' });
  const judged = verdict({ cause });
  store.insertEvents([withCause, without, judged, verdict({ uid: 'none-0001' })].map(ok), RECEIVED);
  const mcp = createMcp({ store, version: '0', name: 'x' });
  const call = (name, args) => /** @type {any} */ (mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;
  const ids = (args) => call('list_handoffs', args).structuredContent.events.map((e) => e.id);
  assert.deepEqual(ids({ cause: 'any' }), [withCause.id]);
  assert.deepEqual(ids({ cause: 'none' }), [without.id]);
  assert.deepEqual(ids({ query: '빼는 조건' }), [withCause.id]);
  const item = call('get_item', { uid: UID }).structuredContent;
  assert.equal(item.events[0].verdict.cause, cause);
  assert.equal(item.verdicts[0].cause, cause);
  store.insertEvents([ok(verdict({ type: 'verdict_undone', verdictId: judged.id }))], RECEIVED);
  assert.deepEqual(ids({ cause: 'any' }), [], '되돌린 판정의 원인은 넘김에서 빠짐');
  store.close();
});

test('MCP: 적용한 규칙을 버전마다 읽고 거르고 센다', () => {
  const store = openDb(':memory:');
  const uids = ['rule-0001', 'rule-0002', 'rule-0003', 'rule-0004'];
  const used = [
    { rules: [{ name: 'fit', version: 1, path: '/w/fit.md' }], ...REJECTED },
    { rules: [{ name: 'fit', version: 2 }, { name: 'fit', version: 2 }, { name: 'copy', version: 1 }] },
    { rules: [] },
    {},
  ].map((over, i) => verdict({ uid: uids[i], ...over }));
  store.insertEvents([...uids.map((uid) => handoff({ uid, at: '2026-12-20T10:00:00+09:00' })), handoff({ uid: 'rule-0005' }), ...used].map(ok), RECEIVED);
  const mcp = createMcp({ store, version: '0', name: 'x' });
  const call = (name, args) => /** @type {any} */ (mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;
  const find = (rule) => call('list_handoffs', { rule }).structuredContent.events.map((e) => e.uid).sort();
  assert.deepEqual(find('fit'), uids.slice(0, 2));
  assert.deepEqual(find('fit v2'), [uids[1]]);
  assert.deepEqual(find('none'), [uids[2]]);
  assert.deepEqual(find('unknown'), [uids[3]], '검수하지 않은 넘김은 기록 없음에 넣지 않음');
  assert.equal(call('list_handoffs', { rule: "fit' OR 1" }).isError, true);
  const of = (uid) => call('get_item', { uid }).structuredContent;
  assert.deepEqual(of(uids[0]).events[0].verdict.rules, [{ name: 'fit', version: 1 }], '이름과 버전만 남김');
  assert.deepEqual(of(uids[1]).verdicts[0].rules, [{ name: 'fit', version: 2 }, { name: 'copy', version: 1 }]);
  assert.deepEqual(of(uids[2]).events[0].verdict.rules, []);
  assert.equal(of(uids[3]).events[0].verdict.rules, null);
  const groups = (args) => call('count_handoffs', { group_by: 'rule', ...args }).structuredContent.groups;
  assert.deepEqual(groups({}).map((g) => [g.value, g.count]), [['copy v1', 1], ['fit v1', 1], ['fit v2', 1]]);
  assert.deepEqual(groups({ verdict: 'rejected' }), [{ value: 'fit v1', count: 1, items: 1 }]);
  store.insertEvents([ok(verdict({ uid: uids[1], type: 'verdict_undone', verdictId: used[1].id }))], RECEIVED);
  assert.deepEqual(find('fit'), [uids[0]], '되돌린 판정의 규칙은 빠짐');
  store.close();
});

test('원인 · 규칙 열이 없던 DB 를 열면 판정을 그대로 두고 열을 더한다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pinproof-cause-'));
  try {
    const path = join(dir, 'pinproof.db');
    const now = openDb(path);
    now.insertEvents([handoff({ uid: UID, at: '2026-12-20T10:00:00+09:00' }), verdict()].map(ok), RECEIVED);
    now.close();
    const old = new DatabaseSync(path);
    old.exec('ALTER TABLE verdicts DROP COLUMN cause; ALTER TABLE verdicts DROP COLUMN rules; DROP TABLE fixes; PRAGMA user_version = 2');
    old.close();
    const store = openDb(path);
    assert.equal(store.itemEvents(UID)[0].verdict, 'approved');
    assert.equal(store.itemEvents(UID)[0].cause, null);
    assert.equal(store.itemEvents(UID)[0].rules, null);
    store.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('설치 id 로 지우기 · 보관 기간은 판정도 지운다', () => {
  const a = seeded();
  assert.equal(a.store.deleteInstall(a.first.installId), 4);
  assert.equal(a.store.count(), 0);
  a.store.close();
  const b = seeded();
  assert.equal(b.store.prune('2027-01-01T00:00:00.000Z'), 4);
  b.store.close();
});

test('판정 표가 없던 DB 를 열면 넘김을 그대로 두고 표를 더한다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pinproof-verdict-'));
  try {
    const path = join(dir, 'pinproof.db');
    const now = openDb(path);
    const h = handoff({ uid: UID, at: '2026-12-20T10:00:00+09:00' });
    now.insertEvents([ok(h)], RECEIVED);
    now.close();
    const old = new DatabaseSync(path);
    old.exec('DROP TABLE verdicts; DROP TABLE fixes; PRAGMA user_version = 1');
    old.close();
    const store = openDb(path);
    assert.equal(store.count(), 1);
    store.insertEvents([ok(verdict())], RECEIVED);
    assert.equal(store.itemEvents(UID)[0].verdict, 'approved');
    store.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

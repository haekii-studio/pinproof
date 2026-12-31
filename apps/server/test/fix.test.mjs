// 에이전트가 고친 내용(record_fix)을 받아 넘김 · 판정에 잇고, 중복 없이 남기는지 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.mjs';
import { normalizeEvent } from '../src/fields.mjs';
import { createMcp } from '../src/mcp.mjs';
import { handoff, verdict } from './helpers.mjs';

const UID = 'mxvr6cns-b3lmlx';
const REJECTED = { result: 'rejected', rejection: { type: 'changed-differently', memo: '좁은 폭에서 다시 잘림' } };
const day = (time) => `2026-12-20T${time}:00+09:00`;

function setup() {
  const store = openDb(':memory:');
  const clock = { now: Date.parse('2026-12-20T20:00:00+09:00') };
  const mcp = createMcp({ store, version: '0', name: 'x', now: () => clock.now });
  const call = (name, args = {}) => /** @type {any} */ (mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;
  const send = (...events) => store.insertEvents(events.map((e) => /** @type {any} */ (normalizeEvent(e)).event), new Date(clock.now).toISOString());
  const fix = (over = {}) => call('record_fix', { uid: UID, at: day('10:30'), cause: '카드 폭을 고정값으로 둠', summary: '고정 폭을 없애고 내용에 맞춰 늘어나게 함', ...over });
  /** 항목의 수정마다 붙은 판정 */
  const judged = () => call('get_item', { uid: UID }).structuredContent.fixes.map((f) => f.verdict?.result ?? null);
  return { store, clock, call, send, fix, judged };
}

test('고친 내용을 남기고 넘김과 함께 읽는다', () => {
  const { store, call, send, fix } = setup();
  const h = handoff({ uid: UID, at: day('10:00') });
  send(h);
  const saved = fix({
    changes: [{ property: 'width', before: '240px' }, { property: 'gap', before: '12px', after: 'calc(100% / 3)' }],
    files: 2, lines_added: 14, lines_removed: 6, rules: [{ name: 'fit-width', version: 2 }], agent: 'claude',
  }).structuredContent;
  assert.equal(saved.duplicate, false);
  const [event] = call('list_handoffs').structuredContent.events;
  assert.deepEqual(event.fixes, [{
    id: saved.id, uid: UID, handoffId: h.id, at: day('10:30'), problem: null,
    cause: '카드 폭을 고정값으로 둠', summary: '고정 폭을 없애고 내용에 맞춰 늘어나게 함',
    changes: [{ property: 'width', before: '240px', after: null }, { property: 'gap', before: '12px', after: 'calc(100% / 3)' }],
    size: { files: 2, linesAdded: 14, linesRemoved: 6 }, rules: [{ name: 'fit-width', version: 2 }], agent: 'claude', verdict: null,
  }]);
  store.close();
});

test('틀린 인자와 경로 · 주소가 든 글은 이유와 함께 거절하고 남기지 않는다', () => {
  const { store, fix } = setup();
  for (const [over, reason] of [
    [{ uid: 'A/B' }, /uid/],
    [{ uid: undefined }, /problem/],
    [{ at: '2026-12-20 10:30' }, /시간대/],
    [{ at: day('21:00') }, /늦습니다/],
    [{ cause: ' ' }, /cause/],
    [{ summary: undefined }, /summary/],
    [{ summary: 'x'.repeat(501) }, /500자/],
    [{ cause: 'src/Card.tsx 의 폭' }, /경로/],
    [{ summary: 'Card.tsx 를 고침' }, /경로/],
    [{ problem: 'https://corp.example 에서 잘림' }, /경로/],
    [{ changes: [{ property: 'gap' }] }, /before/],
    [{ changes: [{ property: 'src/a', after: '1' }] }, /property/],
    [{ changes: [{ property: 'background', after: 'url(/img/a.png)' }] }, /경로/],
    [{ changes: [{ property: 'import', after: './ui/card' }] }, /경로/],
    [{ changes: [{ property: 'gap', after: 16 }] }, /글자/],
    [{ files: -1 }, /정수/],
    [{ rules: [{ name: 'fit-width' }] }, /rules/],
    [{ code: 'const a = 1' }, /모르는 인자/],
    [{ verdict: 'approved' }, /모르는 인자/],
  ]) {
    const r = fix(over);
    assert.equal(r.isError, true, JSON.stringify(over));
    assert.match(r.content[0].text, reason);
  }
  assert.equal(store.count(), 0);
  for (const after of ['16/9', '1 / 2', '.5rem', 'rgb(0 0 0 / 50%)', 'var(--card-gap)', 'cubic-bezier(.4, 0, .2, 1)']) {
    assert.equal(fix({ uid: undefined, problem: after.replace(/[/.]/g, ' '), changes: [{ property: '--v', after }] }).isError, undefined, after);
  }
  store.close();
});

test('판정은 그 수정에만 붙는다: 반려 뒤 다시 고치면 각자의 판정을 가진다', () => {
  const { store, send, fix, judged } = setup();
  fix({ at: day('12:30') });
  // 판정과 넘김이 늦게, 섞여 도착해도 시각으로 잇는다
  send(verdict({ at: day('13:00') }), handoff({ uid: UID, at: day('12:00') }), verdict({ at: day('11:00'), ...REJECTED }), handoff({ uid: UID, at: day('10:00') }));
  fix({ at: '2026-12-20T01:30:00Z' });
  assert.deepEqual(judged(), ['rejected', 'approved']);
  store.close();
});

test('다시 고친 것을 남기지 않았으면 그 승인을 앞선 수정에 붙이지 않는다', () => {
  const a = setup();
  a.fix();
  a.send(handoff({ uid: UID, at: day('10:00') }), verdict({ at: day('11:00'), ...REJECTED }), handoff({ uid: UID, at: day('12:00') }), verdict({ at: day('13:00') }));
  assert.deepEqual(a.judged(), ['rejected']);
  a.store.close();
  // 반려가 서버에 없어도, 새로 넘긴 뒤의 승인은 그 넘김의 것이다
  const b = setup();
  b.fix();
  b.send(handoff({ uid: UID, at: day('10:00') }), handoff({ uid: UID, at: day('12:00') }), verdict({ at: day('13:00') }));
  assert.deepEqual(b.judged(), [null]);
  b.store.close();
});

test('검수 전에 두 번 고치면 마지막 수정에 붙고, 되돌린 판정은 떨어진다', () => {
  const { store, send, fix, judged } = setup();
  const yes = verdict({ at: day('11:00') });
  send(handoff({ uid: UID, at: day('10:00') }), yes);
  fix({ at: day('10:20') });
  fix({ at: day('10:40') });
  assert.deepEqual(judged(), [null, 'approved']);
  send(verdict({ type: 'verdict_undone', verdictId: yes.id }));
  assert.deepEqual(judged(), [null, null]);
  store.close();
});

test('넘긴 바로 그 분에 고쳐도 그 넘김에 붙는다', () => {
  const { store, call, send, fix } = setup();
  const h = handoff({ uid: UID, at: '2026-12-20T10:30:40+09:00' });
  send(h);
  fix();
  assert.equal(call('get_item', { uid: UID }).structuredContent.fixes[0].handoffId, h.id);
  store.close();
});

test('같은 수정을 다시 불러도 하나만 남는다', () => {
  const { store, clock, fix } = setup();
  const first = fix().structuredContent;
  assert.deepEqual(fix({ at: '2026-12-20T01:30:20Z' }).structuredContent, { id: first.id, duplicate: true }, '시간대가 달라도 같은 분');
  assert.equal(fix({ at: day('10:31') }).structuredContent.duplicate, false);
  const loose = { uid: undefined, problem: '긴 이름이 카드 밖으로 넘침' };
  assert.equal(fix(loose).structuredContent.duplicate, false);
  clock.now += 5 * 60_000;
  assert.equal(fix({ ...loose, at: day('10:35') }).structuredContent.duplicate, true);
  clock.now += 20 * 60_000;
  assert.equal(fix(loose).structuredContent.duplicate, false, '한참 뒤의 같은 문제는 재발이므로 새로 남김');
  assert.equal(store.count(), 4);
  store.close();
});

test('list_fixes: 거르고, 항목 없는 수정은 판정과 나눠 센다', () => {
  const { store, call, send, fix } = setup();
  send(handoff({ uid: UID, at: day('10:00') }), verdict({ at: day('11:00'), ...REJECTED }));
  fix({ rules: [{ name: 'fit-width', version: 1 }], changes: [{ property: 'gap', after: '16px' }] });
  fix({ uid: 'other-0001', rules: [] });
  fix({ uid: undefined, problem: '버튼 글자가 두 줄로 꺾임', cause: '줄바꿈을 막지 않음' });
  const list = (args) => call('list_fixes', args).structuredContent;
  assert.deepEqual(list({}).counts, { approved: 0, rejected: 1, unreviewed: 1, without_item: 1 });
  const uids = (args) => list(args).fixes.map((f) => f.uid);
  assert.deepEqual(uids({ item: 'none' }), [null]);
  assert.deepEqual(uids({ query: '꺾임' }), [null]);
  assert.deepEqual(uids({ query: '다시 잘림' }), [UID], '반려 메모도 찾음');
  assert.deepEqual(uids({ verdict: 'rejected' }), [UID]);
  assert.deepEqual(uids({ property: 'gap' }), [UID]);
  assert.deepEqual(uids({ rule: 'fit-width v1' }), [UID]);
  assert.deepEqual(uids({ rule: 'none' }), ['other-0001']);
  assert.deepEqual(uids({ rule: 'unknown' }), [null]);
  assert.equal(list({ limit: 1, offset: 1 }).fixes.length, 1);
  assert.equal(call('list_fixes', { item: 'x' }).isError, true);
  store.close();
});

test('설치를 지우면 그 항목의 수정도 지우고, 보관 기간이 지나면 모두 지운다', () => {
  const { store, send, fix } = setup();
  const h = handoff({ uid: UID, at: day('10:00') });
  send(h);
  fix();
  fix({ uid: undefined, problem: '항목 없음' });
  assert.equal(store.deleteInstall(h.installId), 2);
  assert.equal(store.count(), 1, '항목 없는 수정은 누구 것인지 몰라 남음');
  assert.equal(store.prune('2027-01-01T00:00:00.000Z'), 1);
  store.close();
});

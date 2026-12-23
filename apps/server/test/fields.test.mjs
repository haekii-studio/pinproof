import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEvent, MAX_LENGTH } from '../src/fields.mjs';
import { handoff } from './helpers.mjs';

test('결정 문서의 필드를 저장할 모양으로 바꾼다', () => {
  const raw = handoff({ previousRejection: { type: 'unchanged', memo: '그대로임' } });
  const r = normalizeEvent(raw);
  assert.equal(r.ok, true);
  assert.deepEqual(r.event, {
    id: raw.id,
    type: 'handoff',
    uid: raw.uid,
    installId: raw.installId,
    at: raw.at,
    memo: raw.memo,
    expected: raw.expected,
    kind: 'element',
    targetText: '합계 12,400원',
    targetTag: 'span',
    category: '데이터',
    rejectionType: 'unchanged',
    rejectionMemo: '그대로임',
    env: 'local',
    via: 'background',
    agent: 'claude',
  });
});

test('결정 문서에 없는 필드는 버린다', () => {
  const r = normalizeEvent(
    handoff({ url: 'https://intra.example.com/orders?id=1', html: '<div>', sourcePath: 'src/a.tsx', project: '/Users/me/app', screenshot: 'data:image/png;base64,AAAA' }),
  );
  assert.equal(r.ok, true);
  const values = JSON.stringify(r.event);
  for (const leaked of ['intra.example.com', '<div>', 'src/a.tsx', '/Users/me/app', 'base64']) assert.ok(!values.includes(leaked), leaked);
});

test('선택 필드는 비워도 된다', () => {
  const r = normalizeEvent({ id: handoff().id, type: 'handoff', uid: handoff().uid, installId: handoff().installId, at: '2026-12-20T01:42:00Z', kind: 'paste', memo: '버튼이 잘림' });
  assert.equal(r.ok, true);
  assert.equal(r.event.expected, null);
  assert.equal(r.event.targetTag, null);
  assert.equal(r.event.via, null);
});

test('항목 uid 는 확장프로그램이 만드는 형식(36진수 시각-무작위)과 uuid 를 모두 받는다', () => {
  for (const uid of ['mxvr6cns-b3lmlx', '0f8d7a3a-1111-4222-8333-444455556666']) assert.equal(normalizeEvent(handoff({ uid })).ok, true, uid);
});

test('id 는 소문자로 맞춘다', () => {
  const r = normalizeEvent(handoff({ id: 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE' }));
  assert.equal(r.ok && r.event.id, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee');
});

for (const [name, overrides, reason] of [
  ['사건 id 가 uuid 가 아님', { id: 'abc' }, 'invalid_id'],
  ['uid 없음', { uid: undefined }, 'invalid_uid'],
  ['uid 에 다른 글자', { uid: 'a/b c' }, 'invalid_uid'],
  ['설치 id 가 이메일', { installId: 'me@example.com' }, 'invalid_install_id'],
  ['모르는 사건 종류', { type: 'approved' }, 'invalid_type'],
  ['시간대 없는 시각', { at: '2026-12-20T10:42:00' }, 'invalid_at'],
  ['모르는 항목 종류', { kind: 'video' }, 'invalid_kind'],
  ['메모 없음', { memo: '' }, 'missing_memo'],
  ['메모가 글자가 아님', { memo: 12 }, 'invalid_memo'],
  ['메모가 너무 김', { memo: 'a'.repeat(MAX_LENGTH.memo + 1) }, 'too_long_memo'],
  ['모르는 환경', { env: 'staging' }, 'invalid_env'],
  ['모르는 넘긴 방법', { via: 'email' }, 'invalid_via'],
  ['모르는 반려 유형', { previousRejection: { type: '그대로임' } }, 'invalid_rejection_type'],
  ['배열', [], 'not_object'],
]) {
  test(`받지 않음: ${name}`, () => {
    const raw = Array.isArray(overrides) ? overrides : handoff(overrides);
    assert.deepEqual(normalizeEvent(raw), { ok: false, reason });
  });
}

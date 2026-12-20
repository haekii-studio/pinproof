import { randomUUID } from 'node:crypto';

/** 결정 문서의 필드를 모두 채운 넘김 사건 */
export function handoff(overrides = {}) {
  return {
    id: randomUUID(),
    type: 'handoff',
    uid: `${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`,
    installId: '11111111-2222-4333-8444-555555555555',
    at: '2026-12-20T10:42:00+09:00',
    memo: '합계가 목록과 안 맞음. 삭제한 행이 아직 더해지는 것 같음',
    expected: '삭제한 행은 합계에서 빠짐',
    kind: 'element',
    target: { text: '합계 12,400원', tag: 'SPAN' },
    category: '데이터',
    env: 'local',
    via: 'background',
    agent: 'claude',
    ...overrides,
  };
}

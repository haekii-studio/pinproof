import { describe, expect, it } from 'vitest';
import { parseItemDetail } from '@pinproof/shared';
import type { Handoff } from '../api/pinproof-server';
import { NO_CATEGORY, mergeHandoffs } from './archive-entry';

const local = (id: number, uid: string, created: string) =>
  parseItemDetail(
    `---\nuid: "${uid}"\nid: ${id}\ncategory: "간격"\nstatus: 대기\ncreated: ${created}\nnote: "로컬 ${id}"\n---\n`,
    `00${id}.md`,
    false,
    'p1',
    'demo',
  )!;

const handoff = (
  uid: string,
  at: string,
  over: Partial<Handoff> = {},
): Handoff => ({
  id: `${uid}@${at}`,
  uid,
  at,
  memo: '서버 메모',
  expected: null,
  kind: 'element',
  category: '문구',
  target: null,
  previousRejection: null,
  env: 'local',
  via: 'copy',
  agent: null,
  ...over,
});

describe('mergeHandoffs', () => {
  it('uid 가 같으면 한 줄로 합치고 넘김을 오래된 것부터 둔다', () => {
    const merged = mergeHandoffs(
      [local(1, 'AAAA-1', '2026-12-01T09:00:00+09:00')],
      [
        handoff('aaaa-1', '2026-12-03T09:00:00+09:00', { memo: '다시' }),
        handoff('aaaa-1', '2026-12-02T09:00:00+09:00', { memo: '처음' }),
      ],
    );
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({
      local: true,
      id: 1,
      note: '로컬 1',
      category: '간격',
    });
    expect(merged[0].handoffs.map((h) => h.memo)).toEqual(['처음', '다시']);
  });

  it('서버에만 있는 항목은 프로젝트를 비우고, 시간대가 달라도 새것부터 놓는다', () => {
    const merged = mergeHandoffs(
      [local(1, 'aaaa-1', '2026-12-02T01:00:00Z')],
      [
        handoff('bbbb-1', '2026-12-02T09:30:00+09:00', { memo: '이전 메모' }),
        handoff('bbbb-1', '2026-12-05T09:00:00+09:00', {
          memo: '마지막 메모',
          category: null,
        }),
      ],
    );
    expect(merged.map((e) => e.uid)).toEqual(['aaaa-1', 'bbbb-1']);
    expect(merged[1]).toMatchObject({
      local: false,
      note: '마지막 메모',
      category: NO_CATEGORY,
      projectId: '',
      created: '2026-12-02T09:30:00+09:00',
    });
  });

  it('uid 가 없는 옛 항목은 아무것과도 잇지 않는다', () => {
    const old = { ...local(1, 'x', '2026-12-01T00:00:00Z'), uid: undefined };
    const merged = mergeHandoffs(
      [old],
      [handoff('bbbb-1', '2026-12-01T00:00:00Z')],
    );
    expect(merged.map((e) => [e.local, e.handoffs.length]).sort()).toEqual([
      [false, 1],
      [true, 0],
    ]);
  });
});

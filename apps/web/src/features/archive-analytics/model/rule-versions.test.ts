import { describe, expect, it } from 'vitest';
import { parseItemDetail } from '@pinproof/shared';
import type { Handoff } from '@/entities/handoff/api/pinproof-server';
import { mergeHandoffs } from '@/entities/handoff/model/archive-entry';
import { ruleVersions } from './rule-versions';

/** v1 로 고쳐 반려되고, v2 로 다시 고쳐 승인된 항목 */
const RECORD = `
## 처리 기록

### 2026-12-01 10:00
- 적용한 규칙: fit v1

### 반려 2026-12-01 11:00

- 반려 유형: 그대로임

### 2026-12-03 10:00 (재처리)
- 적용한 규칙: fit v2 · copy v1
`;
const local = parseItemDetail(
  `---\nuid: "aaaa-1"\nid: 1\ncategory: "간격"\nstatus: 완료\ncreated: 2026-12-01T09:00:00+09:00\nreviewed: 2026-12-03T12:00\nnote: "메모"\n---\n\n본문\n${RECORD}`,
  '001.md',
  true,
  'p1',
  'demo',
)!;
const judged = (uid: string, verdict: Handoff['verdict']): Handoff => ({
  id: `${uid}-h`,
  uid,
  at: '2026-12-04T09:00:00+09:00',
  memo: '메모',
  expected: null,
  kind: 'element',
  category: null,
  target: null,
  previousRejection: null,
  env: 'local',
  via: 'copy',
  agent: null,
  verdict,
});

describe('ruleVersions', () => {
  it('처리할 때마다 그때의 버전과 결과로 세고, 서버의 같은 항목은 두 번 세지 않는다', () => {
    const verdict = {
      result: 'approved' as const,
      at: '2026-12-05T09:00:00+09:00',
      rejection: null,
      rules: [{ name: 'fit', version: 2 }],
    };
    const rows = ruleVersions(
      mergeHandoffs(
        [local],
        [
          judged('aaaa-1', verdict),
          judged('bbbb-1', verdict),
          judged('cccc-1', { ...verdict, rules: [] }),
          judged('dddd-1', { ...verdict, rules: null }),
          judged('eeee-1', null),
        ],
      ),
    );
    expect(
      rows.map((r) => [
        r.label,
        r.uses,
        r.approved,
        r.rejected,
        r.first,
        r.last,
      ]),
    ).toEqual([
      ['copy v1', 1, 1, 0, '2026-12-03', '2026-12-03'],
      ['fit v2', 2, 2, 0, '2026-12-03', '2026-12-05'],
      ['fit v1', 1, 0, 1, '2026-12-01', '2026-12-01'],
    ]);
  });

  it('판정을 모르는 옛 서버의 넘김도 읽는다', () => {
    expect(ruleVersions(mergeHandoffs([], [judged('a-1', undefined)]))).toEqual(
      [],
    );
  });
});

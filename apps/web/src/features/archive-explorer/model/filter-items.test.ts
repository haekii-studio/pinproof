import { clusterItemsByIssue } from '@pinproof/shared';
import {
  mergeHandoffs,
  type ArchiveEntry,
} from '@/entities/handoff/model/archive-entry';
import { describe, expect, it } from 'vitest';
import {
  EMPTY_FILTERS,
  NO_RULE,
  dateOf,
  filterItems,
  issueGroupKey,
  kindOf,
  ruleOptions,
  type StatusFilter,
} from './filter-items';

function item(id: number, over: Partial<ArchiveEntry> = {}): ArchiveEntry {
  return {
    local: true,
    handoffs: [],
    id,
    category: '간격',
    status: '대기',
    created: '2026-12-01T09:00:00Z',
    kind: 'element',
    note: `Save 버튼 ${id}`,
    fileName: `${id}.md`,
    archived: false,
    hasResult: false,
    projectId: 'demo',
    projectName: 'demo',
    evidenceMarkdown: '',
    rawMarkdown: '',
    touchedFiles: [],
    ...over,
  };
}

const items = [
  item(1, { issueKey: 'ISSUE-1' }),
  item(2, {
    issueKey: 'ISSUE-1',
    category: '문구',
    archived: true,
    status: '완료',
  }),
  item(3, { created: '2026-12-02T09:00:00Z' }),
  item(4, { kind: 'region' }),
];

describe('filterItems', () => {
  it('조건이 없으면 모두 남긴다', () => {
    expect(filterItems(items, EMPTY_FILTERS)).toEqual(items);
  });

  it('대기, 검수 대기, 보관함은 겹치지 않고 합치면 전체다', () => {
    const all = [...items, item(5, { status: '완료' })];
    const idsOf = (status: StatusFilter) =>
      filterItems(all, { ...EMPTY_FILTERS, status }).map((i) => i.id);
    expect(idsOf('pending')).toEqual([1, 3, 4]);
    expect(idsOf('review')).toEqual([5]);
    expect(idsOf('archived')).toEqual([2]);
  });

  it('카테고리 · 유형 · 날짜 · 검색어를 함께 건다', () => {
    const target = items[0];
    const found = filterItems(items, {
      ...EMPTY_FILTERS,
      category: target.category,
      kind: kindOf(target),
      date: dateOf(target),
      query: target.note.slice(0, 6).toUpperCase(),
    });
    expect(found).toEqual([target]);
  });

  it('이슈 묶음의 개수와 그 이슈로 거른 목록의 개수가 같다', () => {
    // 이슈 키가 없는 항목은 카테고리로 묶이고, 같은 키라도 프로젝트가 다르면 다른 묶음이다
    const mixed = [
      ...items,
      { ...items[0], id: 901, issueKey: undefined },
      { ...items[0], id: 902, projectId: 'other' },
    ];
    for (const cluster of clusterItemsByIssue(mixed)) {
      const found = filterItems(mixed, {
        ...EMPTY_FILTERS,
        issue: issueGroupKey(cluster.items[0] as ArchiveEntry),
      });
      expect(found.length).toBe(cluster.items.length);
    }
  });

  it('출처로 거르고, 양쪽에 있는 항목은 로컬과 DB 모두에 나온다', () => {
    const handoff = (uid: string) => ({
      id: uid,
      uid,
      at: '2026-12-03T09:00:00+09:00',
      memo: `서버 ${uid}`,
      expected: null,
      kind: 'element' as const,
      category: '간격',
      target: null,
      previousRejection: null,
      env: null,
      via: null,
      agent: null,
    });
    const merged = mergeHandoffs(
      [item(1), item(2, { uid: 'both-1' })],
      [handoff('both-1'), handoff('only-db')],
    );
    const names = (over: Partial<typeof EMPTY_FILTERS>) =>
      filterItems(merged, { ...EMPTY_FILTERS, ...over })
        .map((i) => (i.local ? i.id : i.uid))
        .sort();

    expect(names({})).toEqual([1, 2, 'only-db']);
    expect(names({ source: 'local' })).toEqual([1, 2]);
    expect(names({ source: 'db' })).toEqual([2, 'only-db']);
    expect(names({ source: 'db', query: '서버 both' })).toEqual([2]);
    // 서버에만 있는 항목은 처리 상태를 모르므로 대기로도 보관으로도 세지 않는다
    expect(names({ status: 'pending' })).toEqual([1, 2]);
    expect(names({ status: 'archived' })).toEqual([]);
  });
});

describe('적용한 규칙으로 거르기', () => {
  const used = [
    item(1, { rounds: [{ rules: [{ name: 'fit', version: 1 }] }] }),
    item(2, { rounds: [{ rules: [{ name: 'fit', version: 2 }] }] }),
    item(3, { rounds: [{ rules: [] }] }),
    item(4, { rounds: [{}] }),
    item(5),
  ];
  const idsOf = (rule: string) =>
    filterItems(used, { ...EMPTY_FILTERS, rule }).map((i) => i.id);

  it('버전마다, 모든 버전으로, 쓴 규칙이 없는 것으로 거른다', () => {
    expect(idsOf('fit v2')).toEqual([2]);
    expect(idsOf('fit')).toEqual([1, 2]);
    expect(idsOf(NO_RULE)).toEqual([3]);
  });

  it('기록에 있는 규칙만 고르게 하고, 버전이 하나면 모든 버전을 따로 두지 않는다', () => {
    expect(ruleOptions(used).map((o) => o.value)).toEqual([
      'fit',
      'fit v2',
      'fit v1',
      NO_RULE,
    ]);
    expect(ruleOptions(used.slice(0, 1)).map((o) => o.value)).toEqual([
      'fit v1',
    ]);
    expect(ruleOptions(used.slice(3))).toEqual([]);
  });
});

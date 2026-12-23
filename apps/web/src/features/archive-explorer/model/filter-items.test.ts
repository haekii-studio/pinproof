import { clusterItemsByIssue, type ArchiveItemDetail } from '@pinproof/shared';
import { describe, expect, it } from 'vitest';
import { EMPTY_FILTERS, dateOf, filterItems, issueGroupKey, kindOf } from './filter-items';

function item(id: number, over: Partial<ArchiveItemDetail> = {}): ArchiveItemDetail {
  return {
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
  item(2, { issueKey: 'ISSUE-1', category: '문구', archived: true, status: '완료' }),
  item(3, { created: '2026-12-02T09:00:00Z' }),
  item(4, { kind: 'region' }),
];

describe('filterItems', () => {
  it('조건이 없으면 모두 남긴다', () => {
    expect(filterItems(items, EMPTY_FILTERS)).toEqual(items);
  });

  it('대기와 보관함은 겹치지 않고 합치면 전체다', () => {
    const pending = filterItems(items, { ...EMPTY_FILTERS, status: 'pending' });
    const archived = filterItems(items, { ...EMPTY_FILTERS, status: 'archived' });
    expect(pending.length).toBeGreaterThan(0);
    expect(archived.length).toBeGreaterThan(0);
    expect(pending.length + archived.length).toBe(items.length);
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
      const found = filterItems(mixed, { ...EMPTY_FILTERS, issue: issueGroupKey(cluster.items[0]) });
      expect(found.length).toBe(cluster.items.length);
    }
  });
});

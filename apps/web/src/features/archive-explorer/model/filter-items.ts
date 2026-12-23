import { padId, type ArchiveItemDetail, type EvidenceKind } from '@pinproof/shared';

export type StatusFilter = 'all' | 'pending' | 'archived' | 'with-shot';

export interface ItemFilters {
  query: string;
  status: StatusFilter;
  category: string | null;
  kind: EvidenceKind | null;
  /** issueGroupKey() 값 */
  issue: string | null;
  /** 담은 날짜(YYYY-MM-DD) */
  date: string | null;
}

export const EMPTY_FILTERS: ItemFilters = {
  query: '',
  status: 'all',
  category: null,
  kind: null,
  issue: null,
  date: null,
};

export function itemCompositeKey(item: ArchiveItemDetail): string {
  return `${item.projectId}::${item.id}`;
}

/** clusterItemsByIssue 와 같은 기준. 이슈 키가 없으면 카테고리로 묶인다 */
export function issueGroupKey(item: ArchiveItemDetail): string {
  return `${item.projectId}::${item.issueKey || `CAT:${item.category}`}`;
}

/** 유형을 적지 않은 옛 항목은 요소로 본다 */
export function kindOf(item: ArchiveItemDetail): EvidenceKind {
  return item.kind ?? 'element';
}

export function dateOf(item: ArchiveItemDetail): string | null {
  return item.created?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
}

export function filterItems(items: ArchiveItemDetail[], filters: ItemFilters): ArchiveItemDetail[] {
  const query = filters.query.trim().toLowerCase();
  return items.filter((item) => {
    if (filters.category && item.category !== filters.category) return false;
    if (filters.kind && kindOf(item) !== filters.kind) return false;
    if (filters.issue && issueGroupKey(item) !== filters.issue) return false;
    if (filters.date && dateOf(item) !== filters.date) return false;
    if (filters.status === 'pending' && item.archived) return false;
    if (filters.status === 'archived' && !item.archived) return false;
    if (filters.status === 'with-shot' && !item.screenshotUrl) return false;
    if (!query) return true;
    return [
      `#${padId(item.id)}`,
      item.category,
      item.note,
      item.page,
      item.reference,
      item.selector,
      item.issueKey,
      item.issueReason,
      item.projectName,
      item.resultMarkdown,
    ]
      .join(' ')
      .toLowerCase()
      .includes(query);
  });
}

import { padId, type EvidenceKind } from '@pinproof/shared';
import type { ArchiveEntry } from '@/entities/handoff/model/archive-entry';

export type StatusFilter = 'all' | 'pending' | 'archived' | 'with-shot';

/** 데이터가 있는 곳. 로컬과 DB 양쪽에 있는 항목은 어느 쪽으로 걸러도 나온다 */
export type SourceFilter = 'all' | 'local' | 'db';

export interface ItemFilters {
  source: SourceFilter;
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
  source: 'all',
  query: '',
  status: 'all',
  category: null,
  kind: null,
  issue: null,
  date: null,
};

/** 항목을 부르는 이름. 서버에만 있는 항목은 번호를 모른다 */
export function itemLabel(item: ArchiveEntry): string {
  return item.local ? `#${padId(item.id)}` : item.note;
}

export function itemCompositeKey(item: ArchiveEntry): string {
  return item.local ? `${item.projectId}::${item.id}` : `db::${item.uid}`;
}

/** clusterItemsByIssue 와 같은 기준. 이슈 키가 없으면 카테고리로 묶인다 */
export function issueGroupKey(item: ArchiveEntry): string {
  return `${item.projectId}::${item.issueKey || `CAT:${item.category}`}`;
}

/** 유형을 적지 않은 옛 항목은 요소로 본다 */
export function kindOf(item: ArchiveEntry): EvidenceKind {
  return item.kind ?? 'element';
}

export function dateOf(item: ArchiveEntry): string | null {
  return item.created?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
}

export function filterItems(items: ArchiveEntry[], filters: ItemFilters): ArchiveEntry[] {
  const query = filters.query.trim().toLowerCase();
  return items.filter((item) => {
    if (filters.source === 'local' && !item.local) return false;
    if (filters.source === 'db' && item.handoffs.length === 0) return false;
    if (filters.category && item.category !== filters.category) return false;
    if (filters.kind && kindOf(item) !== filters.kind) return false;
    if (filters.issue && issueGroupKey(item) !== filters.issue) return false;
    if (filters.date && dateOf(item) !== filters.date) return false;
    if (filters.status === 'pending' && (!item.local || item.archived)) return false;
    if (filters.status === 'archived' && !item.archived) return false;
    if (filters.status === 'with-shot' && !item.screenshotUrl) return false;
    if (!query) return true;
    return [
      item.local ? `#${padId(item.id)}` : '',
      item.category,
      item.note,
      item.page,
      item.reference,
      item.selector,
      item.issueKey,
      item.issueReason,
      item.projectName,
      item.resultMarkdown,
      ...item.handoffs.flatMap((h) => [h.memo, h.target?.text, h.previousRejection?.memo, h.agent]),
    ]
      .join(' ')
      .toLowerCase()
      .includes(query);
  });
}

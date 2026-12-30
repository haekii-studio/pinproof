import { padId, ruleLabel, type EvidenceKind } from '@pinproof/shared';
import {
  entryRounds,
  type ArchiveEntry,
} from '@/entities/handoff/model/archive-entry';

/** 항목이 지금 있는 자리. 에이전트가 끝낸 항목은 승인하기 전까지 검수 대기다 */
export type ItemState = 'pending' | 'review' | 'archived';

export const STATE_LABEL: Record<ItemState, string> = {
  pending: '대기',
  review: '검수 대기',
  archived: '보관',
};

export type StatusFilter = 'all' | ItemState | 'with-shot';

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
  /** 적용한 규칙의 이름(모든 버전) 또는 ruleLabel() 값. NO_RULE 은 쓴 규칙이 없다고 적은 항목 */
  rule: string | null;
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
  rule: null,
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

export function stateOf(item: ArchiveEntry): ItemState {
  if (item.archived) return 'archived';
  return item.status === '완료' ? 'review' : 'pending';
}

/** 규칙 이름에 쓸 수 없는 글자라 실제 규칙과 겹치지 않는다 */
export const NO_RULE = '없음';

/** 항목 하나에서 규칙으로 거를 수 있는 값: 이름과 버전, 이름만, 쓴 규칙이 없음 */
function ruleKeysOf(item: ArchiveEntry): string[] {
  return entryRounds(item).flatMap(({ rules }) =>
    rules?.length === 0
      ? [NO_RULE]
      : (rules ?? []).flatMap((r) => [r.name, ruleLabel(r)]),
  );
}

/** 거르기에 보일 규칙. 버전이 여럿이면 모든 버전을 함께 고르는 값이 앞에 온다 */
export function ruleOptions(
  items: ArchiveEntry[],
): { value: string; label: string }[] {
  const versions = new Map<string, Map<string, number>>();
  let none = false;
  for (const { rules } of items.flatMap(entryRounds)) {
    if (rules?.length === 0) none = true;
    for (const rule of rules ?? []) {
      const seen = versions.get(rule.name) ?? new Map<string, number>();
      versions.set(rule.name, seen.set(ruleLabel(rule), rule.version ?? 0));
    }
  }
  const options = [...versions]
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([name, seen]) => [
      ...(seen.size > 1 ? [{ value: name, label: `${name} 모든 버전` }] : []),
      ...[...seen]
        .sort((a, b) => b[1] - a[1])
        // 버전을 적지 않은 것만 따로 거를 수는 없다
        .filter(([label]) => seen.size === 1 || label !== name)
        .map(([label]) => ({ value: label, label })),
    ]);
  return none ? [...options, { value: NO_RULE, label: '규칙 없음' }] : options;
}

/** 유형을 적지 않은 옛 항목은 요소로 본다 */
export function kindOf(item: ArchiveEntry): EvidenceKind {
  return item.kind ?? 'element';
}

export function dateOf(item: ArchiveEntry): string | null {
  return item.created?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
}

export function filterItems(
  items: ArchiveEntry[],
  filters: ItemFilters,
): ArchiveEntry[] {
  const query = filters.query.trim().toLowerCase();
  return items.filter((item) => {
    if (filters.source === 'local' && !item.local) return false;
    if (filters.source === 'db' && item.handoffs.length === 0) return false;
    if (filters.category && item.category !== filters.category) return false;
    if (filters.kind && kindOf(item) !== filters.kind) return false;
    if (filters.issue && issueGroupKey(item) !== filters.issue) return false;
    if (filters.rule && !ruleKeysOf(item).includes(filters.rule)) return false;
    if (filters.date && dateOf(item) !== filters.date) return false;
    if (filters.status === 'with-shot') {
      if (!item.screenshotUrl) return false;
    } else if (filters.status !== 'all') {
      // 서버에만 있는 항목은 상태를 모른다
      if (!item.local || stateOf(item) !== filters.status) return false;
    }
    if (!query) return true;
    return [
      item.local ? `#${padId(item.id)}` : '',
      item.category,
      item.note,
      item.page,
      item.reference,
      item.selector,
      ...(item.others ?? []).flatMap((o) => [o.reference, o.selector]),
      item.issueKey,
      item.issueReason,
      item.projectName,
      item.resultMarkdown,
      ...item.handoffs.flatMap((h) => [
        h.memo,
        h.target?.text,
        h.previousRejection?.memo,
        h.agent,
        h.verdict?.rejection?.memo,
        h.verdict?.cause,
      ]),
    ]
      .join(' ')
      .toLowerCase()
      .includes(query);
  });
}

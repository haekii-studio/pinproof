import { KIND_LABEL, type EvidenceKind } from '@pinproof/shared';
import type { ArchiveEntry } from '@/entities/handoff/model/archive-entry';
import { dateOf, kindOf } from '@/features/archive-explorer/model/filter-items';

/** 가리킨 곳. 한 차트에서 가리키면 다른 차트가 그 몫만 보인다 */
export interface Focus {
  category?: string;
  kind?: EvidenceKind;
  date?: string;
}

export function countBy<K>(
  items: ArchiveEntry[],
  keyOf: (item: ArchiveEntry) => K | null,
) {
  const counts = new Map<K, number>();
  for (const item of items) {
    const key = keyOf(item);
    if (key !== null) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

export const cellKey = (kind: EvidenceKind, date: string) => `${kind}::${date}`;

/** 차트의 줄 · 칸과 눈금. 재생하거나 가리켜도 바뀌지 않는다 */
export function chartAxes(items: ArchiveEntry[]) {
  const kindTotals = countBy(items, kindOf);
  const cells = countBy(items, (i) => {
    const date = dateOf(i);
    return date && cellKey(kindOf(i), date);
  });
  return {
    categories: [...countBy(items, (i) => i.category)].sort(
      (a, b) => b[1] - a[1],
    ),
    kindTotals,
    cells,
    dates: [...countBy(items, dateOf).keys()].sort(),
    kinds: (Object.keys(KIND_LABEL) as EvidenceKind[]).filter((k) =>
      kindTotals.has(k),
    ),
    max: Math.max(1, ...cells.values()),
  };
}

/** 앞에서부터 shownDates 일까지 담은 항목. 날짜를 모르는 항목은 처음부터 있던 것으로 본다 */
export function itemsUntil(
  items: ArchiveEntry[],
  dates: string[],
  shownDates: number,
) {
  if (shownDates >= dates.length) return items;
  const shown = new Set(dates.slice(0, shownDates));
  return items.filter((i) => {
    const date = dateOf(i);
    return date === null || shown.has(date);
  });
}

export function matchesFocus(item: ArchiveEntry, focus: Focus): boolean {
  return (
    (focus.category === undefined || item.category === focus.category) &&
    (focus.kind === undefined || kindOf(item) === focus.kind) &&
    (focus.date === undefined || dateOf(item) === focus.date)
  );
}

import { ruleLabel, type AppliedRule } from '@pinproof/shared';
import {
  entryRounds,
  type ArchiveEntry,
} from '@/entities/handoff/model/archive-entry';

/** 규칙의 한 버전이 쓰인 기록. 같은 항목도 반려 뒤 다시 처리하면 따로 센다 */
export interface RuleVersion extends AppliedRule {
  label: string;
  uses: number;
  approved: number;
  rejected: number;
  /** 처음 · 마지막으로 쓴 날짜(YYYY-MM-DD). 시각을 적지 않은 기록만 있으면 없다 */
  first?: string;
  last?: string;
}

/** 규칙마다 버전별로 모은다. 이름 순서, 같은 규칙은 새 버전부터 */
export function ruleVersions(items: ArchiveEntry[]): RuleVersion[] {
  const found = new Map<string, RuleVersion>();
  for (const { rules, verdict, at } of items.flatMap(entryRounds)) {
    const date = at?.slice(0, 10);
    for (const rule of rules ?? []) {
      const label = ruleLabel(rule);
      const row = found.get(label) ?? {
        ...rule,
        label,
        uses: 0,
        approved: 0,
        rejected: 0,
      };
      row.uses += 1;
      if (verdict) row[verdict] += 1;
      if (date && (!row.first || date < row.first)) row.first = date;
      if (date && (!row.last || date > row.last)) row.last = date;
      found.set(label, row);
    }
  }
  return [...found.values()].sort(
    (a, b) =>
      a.name.localeCompare(b.name) || (b.version ?? 0) - (a.version ?? 0),
  );
}

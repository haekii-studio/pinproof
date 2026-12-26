import { Badge, Button, Card, Table } from '@haekii-studio/ui-react';
import { KIND_LABEL, clusterItemsByIssue, hasIssue, padId, type EvidenceKind } from '@pinproof/shared';
import { useMemo } from 'react';
import type { ArchiveEntry } from '@/entities/handoff/model/archive-entry';
import {
  EMPTY_FILTERS,
  dateOf,
  issueGroupKey,
  itemCompositeKey,
  kindOf,
  type ItemFilters,
} from '@/features/archive-explorer/model/filter-items';
import { cn } from '@/shared/lib/cn';

export interface ArchiveAnalyticsPanelProps {
  items: ArchiveEntry[];
  showProject: boolean;
  /** 서버를 연결했으면 DB 에 있는 항목 수도 보인다 */
  showDb: boolean;
  /** 고른 조건 · 항목으로 목록을 연다 */
  onOpenList: (filters: ItemFilters, selectedKey?: string) => void;
}

/** 0건부터 가장 많은 날까지의 농도. 글자는 앞의 셋은 잉크, 뒤의 둘은 종이 색이다 */
const HEAT_ALPHA = [0.04, 0.12, 0.26, 0.74, 0.94];

function heatLevel(count: number, max: number): number {
  return count === 0 ? 0 : Math.max(1, Math.ceil((count / max) * 4));
}

function countBy<K>(items: ArchiveEntry[], keyOf: (item: ArchiveEntry) => K | null) {
  const counts = new Map<K, number>();
  for (const item of items) {
    const key = keyOf(item);
    if (key !== null) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

export function ArchiveAnalyticsPanel({
  items,
  showProject,
  showDb,
  onOpenList,
}: ArchiveAnalyticsPanelProps) {
  // 이슈와 처리 상태는 항목 md 에만 있어 로컬 항목으로만 센다
  const local = useMemo(() => items.filter((i) => i.local), [items]);
  const clusters = useMemo(() => clusterItemsByIssue(local.filter(hasIssue)), [local]);
  const categories = useMemo(
    () => [...countBy(items, (i) => i.category)].sort((a, b) => b[1] - a[1]),
    [items],
  );
  const heat = useMemo(() => {
    const kindTotals = countBy(items, kindOf);
    const cells = countBy(items, (i) => (dateOf(i) ? `${kindOf(i)}::${dateOf(i)}` : null));
    return {
      kindTotals,
      cells,
      dates: [...countBy(items, dateOf).keys()].sort(),
      kinds: (Object.keys(KIND_LABEL) as EvidenceKind[]).filter((k) => kindTotals.has(k)),
      max: Math.max(1, ...cells.values()),
    };
  }, [items]);

  const archived = items.filter((i) => i.archived).length;
  const crossed = clusters.filter((c) => c.humanCategories.length > 1).length;
  const metrics: { label: string; value: number; sub?: string; filters: ItemFilters | null }[] = [
    { label: '전체', value: items.length, filters: EMPTY_FILTERS },
    ...(showDb
      ? [
          {
            label: 'DB',
            value: items.filter((i) => i.handoffs.length > 0).length,
            filters: { ...EMPTY_FILTERS, source: 'db' as const },
          },
        ]
      : []),
    {
      label: '대기',
      value: local.length - archived,
      filters: { ...EMPTY_FILTERS, status: 'pending' },
    },
    {
      label: '보관',
      value: archived,
      sub: local.length > 0 ? `${Math.round((archived / local.length) * 100)}%` : undefined,
      filters: { ...EMPTY_FILTERS, status: 'archived' },
    },
    {
      label: '스크린샷',
      value: items.filter((i) => i.screenshotUrl).length,
      filters: { ...EMPTY_FILTERS, status: 'with-shot' },
    },
    {
      label: '이슈 묶음',
      value: clusters.length,
      sub: crossed > 0 ? `여러 카테고리 ${crossed}` : undefined,
      filters: null,
    },
  ];
  const topCategory = categories[0]?.[1] ?? 1;
  const heatColumns = {
    gridTemplateColumns: `4rem repeat(${heat.dates.length}, minmax(2.25rem, 1fr)) 2.5rem`,
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        className={cn(
          'grid grid-cols-2 gap-px overflow-hidden rounded-[2px] border border-line bg-line',
          metrics.length % 2 === 1
            ? 'first:*:max-sm:col-span-2 sm:grid-cols-5'
            : 'sm:grid-cols-3 xl:grid-cols-6',
        )}
      >
        {metrics.map(({ label, value, sub, filters }) => {
          const body = (
            <>
              <span className="text-xs text-ink-soft">{label}</span>
              <span className="flex items-baseline gap-2">
                <span className="font-mono text-2xl font-bold tabular-nums">{value}</span>
                {sub && <span className="text-xs text-ink-soft tabular-nums">{sub}</span>}
              </span>
            </>
          );
          const box = 'flex flex-col gap-1.5 bg-surface p-4 text-left';
          return filters ? (
            <button
              key={label}
              type="button"
              onClick={() => onOpenList(filters)}
              className={cn(
                box,
                'group cursor-pointer -outline-offset-2 hover:underline underline-offset-4',
              )}
            >
              {body}
            </button>
          ) : (
            <div key={label} className={box}>
              {body}
            </div>
          );
        })}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card size="s" header={<h2>카테고리</h2>}>
          <ul className="flex flex-col">
            {categories.map(([category, count]) => (
              <li key={category}>
                <button
                  type="button"
                  onClick={() => onOpenList({ ...EMPTY_FILTERS, category })}
                  className="grid w-full cursor-pointer grid-cols-[minmax(5rem,9rem)_1fr_4.5rem] items-center gap-3 rounded-[2px] py-1.5 text-left text-[13px] hover:bg-wash"
                >
                  <span className="truncate">{category}</span>
                  <span aria-hidden="true" className="h-3">
                    <span
                      className="block h-full rounded-[2px] bg-ink"
                      style={{ width: `${(count / topCategory) * 100}%` }}
                    />
                  </span>
                  <span className="text-right font-mono text-xs tabular-nums">
                    {count}{' '}
                    <span className="text-ink-soft">
                      {Math.round((count / items.length) * 100)}%
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <Card size="s" header={<h2>날짜별 유형</h2>}>
          <div className="overflow-x-auto pb-1" tabIndex={0} role="region" aria-label="날짜별 유형">
            <div className="flex min-w-fit flex-col gap-1.5">
              <div
                className="grid gap-1.5 font-mono text-[11px] text-ink-soft tabular-nums"
                style={heatColumns}
              >
                <span />
                {heat.dates.map((date) => (
                  <span key={date} title={date} className="text-center">
                    {date.slice(5)}
                  </span>
                ))}
              </div>
              {heat.kinds.map((kind) => (
                <div key={kind} className="grid items-center gap-1.5" style={heatColumns}>
                  <button
                    type="button"
                    onClick={() => onOpenList({ ...EMPTY_FILTERS, kind })}
                    className="cursor-pointer truncate text-left text-[13px] underline-offset-4 hover:underline"
                  >
                    {KIND_LABEL[kind]}
                  </button>
                  {heat.dates.map((date) => {
                    const count = heat.cells.get(`${kind}::${date}`) ?? 0;
                    const level = heatLevel(count, heat.max);
                    const look = cn(
                      'flex h-8 items-center justify-center rounded-[2px] font-mono text-xs tabular-nums',
                      level >= 3 ? 'text-inverse' : 'text-ink',
                    );
                    const style = { backgroundColor: `rgb(var(--ink-rgb) / ${HEAT_ALPHA[level]})` };
                    return count > 0 ? (
                      <button
                        key={date}
                        type="button"
                        aria-label={`${date} ${KIND_LABEL[kind]} ${count}건`}
                        onClick={() => onOpenList({ ...EMPTY_FILTERS, kind, date })}
                        className={cn(look, 'cursor-pointer hover:outline hover:outline-ink')}
                        style={style}
                      >
                        {count}
                      </button>
                    ) : (
                      <span key={date} className={look} style={style} />
                    );
                  })}
                  <span className="text-right font-mono text-xs tabular-nums">
                    {heat.kindTotals.get(kind)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      {clusters.length > 0 && (
        <section className="flex flex-col gap-2 pt-2">
          <h2 className="text-base font-semibold">이슈 묶음</h2>
          <Table
            size="s"
            aria-label="이슈 묶음"
            className="min-w-[46rem]"
            scrollProps={{ tabIndex: 0, role: 'region', 'aria-label': '이슈 묶음 표' }}
          >
            <thead>
              <tr>
                <th scope="col">이슈</th>
                {showProject && <th scope="col">프로젝트</th>}
                <th scope="col">카테고리</th>
                <th scope="col">항목</th>
                <th scope="col" data-align="end">
                  완료
                </th>
              </tr>
            </thead>
            <tbody>
              {clusters.map((cluster) => {
                const key = issueGroupKey(cluster.items[0] as ArchiveEntry);
                return (
                  <tr key={key}>
                    <td>
                      <button
                        type="button"
                        onClick={() => onOpenList({ ...EMPTY_FILTERS, issue: key })}
                        className="cursor-pointer text-left font-semibold underline-offset-4 hover:underline"
                      >
                        {cluster.title}
                      </button>
                      <p className="mt-0.5 max-w-[60ch] text-xs text-ink-soft">{cluster.reason}</p>
                    </td>
                    {showProject && <td className="font-mono text-xs">{cluster.projectName}</td>}
                    <td>
                      <span className="flex flex-wrap gap-1">
                        {cluster.humanCategories.map((category) => (
                          <Badge key={category} size="xs">
                            {category}
                          </Badge>
                        ))}
                      </span>
                    </td>
                    <td>
                      <span className="flex flex-wrap gap-1">
                        {cluster.items.map((item) => (
                          <Button
                            key={item.id}
                            size="xs"
                            variant="outlined"
                            onClick={() =>
                              onOpenList(
                                { ...EMPTY_FILTERS, issue: key },
                                itemCompositeKey(item as ArchiveEntry),
                              )
                            }
                          >
                            #{padId(item.id)}
                          </Button>
                        ))}
                      </span>
                    </td>
                    <td data-align="end">{cluster.completionRate}%</td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </section>
      )}
    </div>
  );
}

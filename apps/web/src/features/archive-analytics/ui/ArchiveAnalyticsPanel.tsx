import { Badge, Button, Table } from '@haekii-studio/ui-react';
import { clusterItemsByIssue, hasIssue, padId } from '@pinproof/shared';
import { useMemo } from 'react';
import type { ArchiveEntry } from '@/entities/handoff/model/archive-entry';
import {
  EMPTY_FILTERS,
  issueGroupKey,
  itemCompositeKey,
  stateOf,
  type ItemFilters,
  type ItemState,
} from '@/features/archive-explorer/model/filter-items';
import { cn } from '@/shared/lib/cn';
import { ruleVersions } from '../model/rule-versions';
import { ActivityCharts } from './ActivityCharts';

export interface ArchiveAnalyticsPanelProps {
  items: ArchiveEntry[];
  showProject: boolean;
  /** 서버를 연결했으면 DB 에 있는 항목 수도 보인다 */
  showDb: boolean;
  /** 고른 조건 · 항목으로 목록을 연다 */
  onOpenList: (filters: ItemFilters, selectedKey?: string) => void;
}

export function ArchiveAnalyticsPanel({
  items,
  showProject,
  showDb,
  onOpenList,
}: ArchiveAnalyticsPanelProps) {
  // 이슈와 처리 상태는 항목 md 에만 있어 로컬 항목으로만 센다
  const local = useMemo(() => items.filter((i) => i.local), [items]);
  const clusters = useMemo(
    () => clusterItemsByIssue(local.filter(hasIssue)),
    [local],
  );

  const rules = useMemo(() => ruleVersions(items), [items]);

  const countOf = (state: ItemState) =>
    local.filter((i) => stateOf(i) === state).length;
  const archived = countOf('archived');
  const crossed = clusters.filter((c) => c.humanCategories.length > 1).length;
  const metrics: {
    label: string;
    value: number;
    sub?: string;
    filters: ItemFilters | null;
  }[] = [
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
      value: countOf('pending'),
      filters: { ...EMPTY_FILTERS, status: 'pending' },
    },
    {
      label: '검수 대기',
      value: countOf('review'),
      filters: { ...EMPTY_FILTERS, status: 'review' },
    },
    {
      label: '보관',
      value: archived,
      sub:
        local.length > 0
          ? `${Math.round((archived / local.length) * 100)}%`
          : undefined,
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

  return (
    <div className='flex flex-col gap-4'>
      <div
        className={cn(
          'grid grid-cols-3 gap-px overflow-hidden rounded-[2px] border border-line bg-line',
          metrics.length % 2 === 1
            ? '*:first:max-xl:col-span-3 xl:grid-cols-7'
            : 'xl:grid-cols-6',
        )}
      >
        {metrics.map(({ label, value, sub, filters }) => {
          const body = (
            <>
              <span className='text-xs text-ink-soft'>{label}</span>
              <span className='flex flex-wrap items-baseline gap-x-2'>
                <span className='font-mono text-2xl font-bold tabular-nums'>
                  {value}
                </span>
                {sub && (
                  <span className='text-xs text-ink-soft tabular-nums'>
                    {sub}
                  </span>
                )}
              </span>
            </>
          );
          const box = 'flex flex-col gap-1.5 bg-surface p-3 text-left sm:p-4';
          return filters ? (
            <button
              key={label}
              type='button'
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

      <ActivityCharts items={items} onOpenList={onOpenList} />

      {rules.length > 0 && (
        <section className='flex flex-col gap-2 pt-2'>
          <h2 className='text-base font-semibold'>적용한 규칙</h2>
          <Table
            size='s'
            aria-label='적용한 규칙'
            className='min-w-[34rem]'
            scrollProps={{
              tabIndex: 0,
              role: 'region',
              'aria-label': '적용한 규칙 표',
            }}
          >
            <thead>
              <tr>
                <th scope='col'>규칙</th>
                <th scope='col'>쓴 기간</th>
                <th scope='col' data-align='end'>
                  처리
                </th>
                <th scope='col' data-align='end'>
                  승인
                </th>
                <th scope='col' data-align='end'>
                  반려
                </th>
              </tr>
            </thead>
            <tbody>
              {rules.map((rule) => (
                <tr key={rule.label}>
                  <td>
                    <button
                      type='button'
                      onClick={() =>
                        onOpenList({ ...EMPTY_FILTERS, rule: rule.label })
                      }
                      className='cursor-pointer text-left font-mono font-semibold underline-offset-4 hover:underline'
                    >
                      {rule.label}
                    </button>
                  </td>
                  <td className='font-mono text-xs whitespace-nowrap'>
                    {[...new Set([rule.first, rule.last])]
                      .filter(Boolean)
                      .join(' ~ ') || '-'}
                  </td>
                  <td data-align='end'>{rule.uses}</td>
                  <td data-align='end'>{rule.approved}</td>
                  <td data-align='end'>{rule.rejected}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      )}

      {clusters.length > 0 && (
        <section className='flex flex-col gap-2 pt-2'>
          <h2 className='text-base font-semibold'>이슈 묶음</h2>
          <Table
            size='s'
            aria-label='이슈 묶음'
            className='min-w-[46rem]'
            scrollProps={{
              tabIndex: 0,
              role: 'region',
              'aria-label': '이슈 묶음 표',
            }}
          >
            <thead>
              <tr>
                <th scope='col'>이슈</th>
                {showProject && <th scope='col'>프로젝트</th>}
                <th scope='col'>카테고리</th>
                <th scope='col'>항목</th>
                <th scope='col' data-align='end'>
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
                        type='button'
                        onClick={() =>
                          onOpenList({ ...EMPTY_FILTERS, issue: key })
                        }
                        className='cursor-pointer text-left font-semibold underline-offset-4 hover:underline'
                      >
                        {cluster.title}
                      </button>
                      <p className='mt-0.5 max-w-[60ch] text-xs text-ink-soft'>
                        {cluster.reason}
                      </p>
                    </td>
                    {showProject && (
                      <td className='font-mono text-xs'>
                        {cluster.projectName}
                      </td>
                    )}
                    <td>
                      <span className='flex flex-wrap gap-1'>
                        {cluster.humanCategories.map((category) => (
                          <Badge key={category} size='xs'>
                            {category}
                          </Badge>
                        ))}
                      </span>
                    </td>
                    <td>
                      <span className='flex flex-wrap gap-1'>
                        {cluster.items.map((item) => (
                          <Button
                            key={item.id}
                            size='xs'
                            variant='outlined'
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
                    <td data-align='end'>{cluster.completionRate}%</td>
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

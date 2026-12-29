import { Button, Card } from '@haekii-studio/ui-react';
import { KIND_LABEL } from '@pinproof/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ArchiveEntry } from '@/entities/handoff/model/archive-entry';
import {
  EMPTY_FILTERS,
  dateOf,
  kindOf,
  type ItemFilters,
} from '@/features/archive-explorer/model/filter-items';
import { cn } from '@/shared/lib/cn';
import { prefersReducedMotion } from '@/shared/lib/motion';
import { PlayIcon } from '@/shared/ui/kit/icon';
import { useReplay } from '../lib/use-replay';
import {
  cellKey,
  chartAxes,
  countBy,
  itemsUntil,
  matchesFocus,
  type Focus,
} from '../model/activity';

/** 0건부터 가장 많은 날까지의 농도. 글자는 앞의 셋은 잉크, 뒤의 둘은 종이 색이다 */
const HEAT_ALPHA = [0.04, 0.12, 0.26, 0.74, 0.94];

function heatLevel(count: number, max: number): number {
  return count === 0 ? 0 : Math.max(1, Math.ceil((count / max) * 4));
}

const EASE = 'duration-300 ease-out motion-reduce:transition-none';

export interface ActivityChartsProps {
  items: ArchiveEntry[];
  onOpenList: (filters: ItemFilters) => void;
}

/** 카테고리와 날짜별 유형. 날짜 순서로 쌓이며 재생되고, 한쪽을 가리키면 다른 쪽이 그 몫만 보인다 */
export function ActivityCharts({ items, onOpenList }: ActivityChartsProps) {
  const axes = useMemo(() => chartAxes(items), [items]);
  const { step, playing, replay } = useReplay(axes.dates.length);
  const [focus, setFocus] = useState<Focus | null>(null);

  const shown = useMemo(
    () => itemsUntil(items, axes.dates, step),
    [items, axes, step],
  );
  const byCategory = countBy(shown, (i) => i.category);
  // 가리킨 차트는 그대로 두고 맞은편만 걸러야 두 값을 견줄 수 있다
  const barFocus = focus && focus.category === undefined ? focus : null;
  const cellFocus = focus?.category !== undefined ? focus : null;
  const inBars = barFocus
    ? countBy(
        shown.filter((i) => matchesFocus(i, barFocus)),
        (i) => i.category,
      )
    : byCategory;
  const cellItems = cellFocus
    ? shown.filter((i) => matchesFocus(i, cellFocus))
    : shown;
  const inKinds = countBy(cellItems, kindOf);
  const inCells = countBy(cellItems, (i) => {
    const date = dateOf(i);
    return date && cellKey(kindOf(i), date);
  });

  // 날짜가 칸보다 많으면 재생 중인 날짜를 따라가고, 끝나면 최근 날짜가 보인다
  const scroller = useRef<HTMLDivElement>(null);
  const progress = Math.min(1, step / Math.max(1, axes.dates.length));
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) * progress;
  }, [progress, axes.dates.length]);

  const point = (next: Focus) => ({
    onPointerEnter: (e: React.PointerEvent) =>
      e.pointerType === 'mouse' && setFocus(next),
    onPointerLeave: () => setFocus(null),
    onFocus: () => setFocus(next),
    onBlur: () => setFocus(null),
  });

  const top = axes.categories[0]?.[1] ?? 1;
  const columns = {
    gridTemplateColumns: `3.25rem repeat(${axes.dates.length}, minmax(2.25rem, 1fr)) 1.5rem`,
  };
  const pinned = 'sticky left-0 z-1 bg-surface';

  return (
    <div className='grid gap-4 sm:grid-cols-2'>
      <Card
        size='s'
        className='@container min-w-0'
        header={<h2 className='flex min-h-8 items-center'>카테고리</h2>}
      >
        <ul className='flex flex-col'>
          {axes.categories.map(([category, total]) => {
            const count = inBars.get(category) ?? 0;
            return (
              <li key={category}>
                <button
                  type='button'
                  aria-label={`${category} ${total}건`}
                  onClick={() => onOpenList({ ...EMPTY_FILTERS, category })}
                  {...point({ category })}
                  className='grid w-full cursor-pointer grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-[2px] py-1.5 text-left text-[13px] hover:bg-wash @sm:grid-cols-[minmax(5rem,9rem)_1fr_4.5rem]'
                >
                  <span className='truncate'>{category}</span>
                  <span className='relative h-3 @max-sm:order-last @max-sm:col-span-2'>
                    <span
                      className={cn(
                        'absolute inset-y-0 left-0 rounded-[2px] bg-wash-strong transition-[width]',
                        EASE,
                      )}
                      style={{
                        width: `${((byCategory.get(category) ?? 0) / top) * 100}%`,
                      }}
                    />
                    <span
                      data-bar={category}
                      className={cn(
                        'absolute inset-y-0 left-0 rounded-[2px] bg-ink transition-[width]',
                        EASE,
                      )}
                      style={{ width: `${(count / top) * 100}%` }}
                    />
                  </span>
                  <span className='text-right font-mono text-xs tabular-nums'>
                    {count}{' '}
                    <span className='text-ink-soft'>
                      {Math.round((count / items.length) * 100)}%
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card
        size='s'
        className='min-w-0'
        header={
          <div className='flex min-h-8 items-center justify-between gap-2'>
            <h2 className='truncate'>날짜별 유형</h2>
            {axes.dates.length > 1 && !prefersReducedMotion() && (
              <Button
                size='xs'
                variant='plain'
                aria-label='날짜 순서로 재생'
                disabled={playing}
                onClick={replay}
              >
                <PlayIcon size={14} />
              </Button>
            )}
          </div>
        }
      >
        <div
          ref={scroller}
          className='overflow-x-auto pb-1'
          tabIndex={0}
          role='region'
          aria-label='날짜별 유형'
        >
          <div className='flex min-w-fit flex-col gap-1.5'>
            <div
              className='grid gap-1.5 font-mono text-[11px] text-ink-soft tabular-nums'
              style={columns}
            >
              <span className={pinned} />
              {axes.dates.map((date, i) => (
                <span
                  key={date}
                  title={date}
                  className={cn(
                    'text-center transition-colors',
                    EASE,
                    playing && i === step - 1 && 'font-bold text-ink',
                  )}
                >
                  {date.slice(5)}
                </span>
              ))}
            </div>
            {axes.kinds.map((kind) => (
              <div
                key={kind}
                className='grid items-center gap-1.5'
                style={columns}
              >
                <button
                  type='button'
                  onClick={() => onOpenList({ ...EMPTY_FILTERS, kind })}
                  {...point({ kind })}
                  className={cn(
                    pinned,
                    'h-8 cursor-pointer truncate text-left text-[13px] underline-offset-4 hover:underline',
                  )}
                >
                  {KIND_LABEL[kind]}
                </button>
                {axes.dates.map((date) => {
                  const total = axes.cells.get(cellKey(kind, date)) ?? 0;
                  const count = inCells.get(cellKey(kind, date)) ?? 0;
                  const level = heatLevel(count, axes.max);
                  const look = cn(
                    'flex h-8 items-center justify-center rounded-[2px] font-mono text-xs tabular-nums transition-[background-color,scale]',
                    EASE,
                    level >= 3 ? 'text-inverse' : 'text-ink',
                  );
                  const style = {
                    backgroundColor: `rgb(var(--ink-rgb) / ${HEAT_ALPHA[level]})`,
                  };
                  return total > 0 ? (
                    <button
                      key={date}
                      type='button'
                      aria-label={`${date} ${KIND_LABEL[kind]} ${total}건`}
                      onClick={() =>
                        onOpenList({ ...EMPTY_FILTERS, kind, date })
                      }
                      {...point({ kind, date })}
                      className={cn(
                        look,
                        'cursor-pointer hover:outline hover:outline-ink',
                        count === 0 && 'motion-safe:scale-75',
                      )}
                      style={style}
                    >
                      {count > 0 && count}
                    </button>
                  ) : (
                    <span key={date} className={look} style={style} />
                  );
                })}
                <span className='text-right font-mono text-xs tabular-nums'>
                  {inKinds.get(kind) ?? 0}
                </span>
              </div>
            ))}
          </div>
        </div>
      </Card>
    </div>
  );
}

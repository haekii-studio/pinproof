import {
  Badge,
  Button,
  Checkbox,
  EmptyState,
  SegmentedControl,
  Select,
  TextField,
  useToast,
} from '@haekii-studio/ui-react';
import {
  KIND_LABEL,
  issueTitle,
  itemsPrompt,
  type EvidenceKind,
} from '@pinproof/shared';
import { useMemo, useState, type ReactNode } from 'react';
import type { ArchiveEntry } from '@/entities/handoff/model/archive-entry';
import { cn } from '@/shared/lib/cn';
import {
  ArchiveIcon,
  ArrowRightIcon,
  ImageIcon,
  RestoreIcon,
  SearchIcon,
  TrashIcon,
  XIcon,
} from '@/shared/ui/kit/icon';
import {
  EMPTY_FILTERS,
  STATE_LABEL,
  filterItems,
  itemCompositeKey,
  itemLabel,
  kindOf,
  ruleOptions,
  stateOf,
  type ItemFilters,
  type SourceFilter,
  type StatusFilter,
} from '../model/filter-items';
import { ItemActionDialog, type ItemAction } from './ItemActionDialog';
import { ItemDetail } from './ItemDetail';

const SOURCE_OPTIONS: { value: SourceFilter; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'local', label: '로컬' },
  { value: 'db', label: 'DB' },
];

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: '모든 상태' },
  { value: 'pending', label: '대기' },
  { value: 'review', label: '검수 대기' },
  { value: 'archived', label: '보관함' },
  { value: 'with-shot', label: '스크린샷' },
];

export interface ArchiveExplorerProps {
  items: ArchiveEntry[];
  showProject: boolean;
  /** 연결하지 않은 출처를 골랐을 때 목록 대신 보일 것 */
  notConnected: Partial<Record<SourceFilter, ReactNode>>;
  filters: ItemFilters;
  onChangeFilters: (filters: ItemFilters) => void;
  selectedKey: string | null;
  onSelectKey: (key: string | null) => void;
  onAction: (action: ItemAction) => Promise<void>;
}

export function ArchiveExplorer({
  items,
  showProject,
  notConnected,
  filters,
  onChangeFilters,
  selectedKey,
  onSelectKey,
  onAction,
}: ArchiveExplorerProps) {
  const toast = useToast();
  const [checkedKeys, setCheckedKeys] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const [action, setAction] = useState<ItemAction | null>(null);

  const categories = useMemo(
    () => [...new Set(items.map((i) => i.category))].sort(),
    [items],
  );
  const kinds = useMemo(() => {
    const used = new Set(items.map(kindOf));
    return (Object.keys(KIND_LABEL) as EvidenceKind[]).filter((k) =>
      used.has(k),
    );
  }, [items]);
  const rules = useMemo(() => ruleOptions(items), [items]);
  const visible = useMemo(() => filterItems(items, filters), [items, filters]);
  const picked = visible.find((i) => itemCompositeKey(i) === selectedKey);
  // 넓은 화면은 목록 옆이 비지 않게 첫 항목을 보여 주고, 좁은 화면은 고른 뒤에만 상세로 바꾼다
  const active = picked ?? visible[0];

  // 서버에만 있는 항목은 읽기만 되므로 고를 수 없다
  const selectable = visible.filter((i) => i.local);
  const checked = selectable.filter((i) =>
    checkedKeys.has(itemCompositeKey(i)),
  );
  const checkedPending = checked.filter((i) => !i.archived);
  const checkedArchived = checked.filter((i) => i.archived);

  const patch = (next: Partial<ItemFilters>) =>
    onChangeFilters({ ...filters, ...next });

  const toggle = (key: string) =>
    setCheckedKeys((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const copyPrompt = async (item: ArchiveEntry) => {
    try {
      await navigator.clipboard.writeText(
        itemsPrompt([item.fileName], item.category),
      );
      toast.show({ title: '프롬프트를 복사했습니다.' });
    } catch {
      toast.show({ title: '프롬프트를 복사하지 못했습니다.', color: 'danger' });
    }
  };

  return (
    <div className='flex min-h-0 flex-1 flex-col gap-3'>
      <div className={cn('flex flex-col gap-3', picked && 'max-lg:hidden')}>
        <div className='flex flex-wrap gap-2'>
          <TextField
            type='search'
            aria-label='항목 검색'
            placeholder='번호, 메모, 경로, 이슈, 처리 기록'
            className='w-full sm:w-auto sm:min-w-56 sm:flex-1'
            start={<SearchIcon size={14} />}
            value={filters.query}
            onChange={(e) => patch({ query: e.target.value })}
          />
          <div className='grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto'>
            <Select
              aria-label='카테고리'
              className='sm:w-44'
              value={filters.category ?? ''}
              onChange={(e) => patch({ category: e.target.value || null })}
            >
              <option value=''>모든 카테고리</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Select
              aria-label='유형'
              className='sm:w-32'
              value={filters.kind ?? ''}
              onChange={(e) =>
                patch({ kind: (e.target.value || null) as EvidenceKind | null })
              }
            >
              <option value=''>모든 유형</option>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </Select>
            {rules.length > 0 && (
              <Select
                aria-label='적용한 규칙'
                className='max-sm:col-span-2 sm:w-44'
                value={filters.rule ?? ''}
                onChange={(e) => patch({ rule: e.target.value || null })}
              >
                <option value=''>모든 규칙</option>
                {rules.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </Select>
            )}
          </div>
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <SegmentedControl
            label='출처'
            size='s'
            fit='content'
            options={SOURCE_OPTIONS}
            value={filters.source}
            onValueChange={(source) =>
              patch({ source: source as SourceFilter })
            }
          />
          <SegmentedControl
            label='상태'
            size='s'
            fit='content'
            options={STATUS_OPTIONS}
            value={filters.status}
            onValueChange={(status) =>
              patch({ status: status as StatusFilter })
            }
          />
          {filters.issue && (
            <Button
              size='s'
              variant='filled'
              end={<XIcon size={12} />}
              aria-label='이슈 필터 지우기'
              onClick={() => patch({ issue: null })}
            >
              {issueTitle(filters.issue.slice(filters.issue.indexOf('::') + 2))}
            </Button>
          )}
          {filters.date && (
            <Button
              size='s'
              variant='filled'
              end={<XIcon size={12} />}
              aria-label='날짜 필터 지우기'
              onClick={() => patch({ date: null })}
            >
              {filters.date}
            </Button>
          )}
        </div>
      </div>

      {notConnected[filters.source] ? (
        notConnected[filters.source]
      ) : visible.length === 0 || !active ? (
        <EmptyState
          role='status'
          className='flex-1'
          title='조건에 맞는 항목이 없습니다'
          actions={
            <Button
              variant='outlined'
              onClick={() => onChangeFilters(EMPTY_FILTERS)}
            >
              필터 지우기
            </Button>
          }
        />
      ) : (
        <div className='grid min-h-0 flex-1 rounded-[2px] border border-line bg-surface lg:grid-cols-[minmax(20rem,5fr)_7fr]'>
          <div
            className={cn(
              'flex min-h-0 min-w-0 flex-col lg:border-r lg:border-line',
              picked && 'max-lg:hidden',
            )}
          >
            <div className='flex min-h-12 flex-wrap items-center gap-1.5 border-b border-line px-4 py-1.5'>
              <label className='mr-auto inline-flex cursor-pointer items-center gap-2.5 text-xs text-ink-soft tabular-nums'>
                <Checkbox
                  size='s'
                  aria-label='보이는 항목 모두 선택'
                  disabled={selectable.length === 0}
                  checked={
                    checked.length > 0 && checked.length === selectable.length
                  }
                  indeterminate={
                    checked.length > 0 && checked.length < selectable.length
                  }
                  onChange={() =>
                    setCheckedKeys(
                      checked.length === selectable.length
                        ? new Set()
                        : new Set(selectable.map(itemCompositeKey)),
                    )
                  }
                />
                {checked.length > 0
                  ? `${checked.length}건 선택`
                  : `${visible.length}건`}
              </label>
              {checkedPending.length > 0 && (
                <Button
                  size='s'
                  variant='outlined'
                  start={<ArchiveIcon size={13} />}
                  onClick={() =>
                    setAction({ kind: 'archive', items: checkedPending })
                  }
                >
                  보관 {checkedPending.length}
                </Button>
              )}
              {checkedArchived.length > 0 && (
                <Button
                  size='s'
                  variant='outlined'
                  start={<RestoreIcon size={13} />}
                  onClick={() =>
                    setAction({ kind: 'restore', items: checkedArchived })
                  }
                >
                  대기로 {checkedArchived.length}
                </Button>
              )}
              {checked.length > 0 && (
                <Button
                  size='s'
                  variant='plain'
                  color='danger'
                  start={<TrashIcon size={13} />}
                  onClick={() => setAction({ kind: 'delete', items: checked })}
                >
                  삭제 {checked.length}
                </Button>
              )}
            </div>
            <ul
              aria-label='항목'
              className='min-h-0 flex-1 divide-y divide-line lg:overflow-y-auto'
            >
              {visible.map((item) => {
                const key = itemCompositeKey(item);
                const isActive = item === active;
                return (
                  <li
                    key={key}
                    className={cn(
                      'flex items-start gap-2.5 pl-4 hover:bg-wash',
                      isActive && 'lg:bg-wash-strong',
                    )}
                  >
                    <Checkbox
                      size='s'
                      className={cn('mt-3.5', !item.local && 'invisible')}
                      aria-label={`${itemLabel(item)} 선택`}
                      disabled={!item.local}
                      checked={checkedKeys.has(key)}
                      onChange={() => toggle(key)}
                    />
                    <button
                      type='button'
                      aria-current={isActive ? 'true' : undefined}
                      onClick={() => onSelectKey(key)}
                      className='flex min-w-0 flex-1 cursor-pointer flex-col gap-1.5 py-3 pr-4 text-left -outline-offset-2'
                    >
                      <span className='flex w-full items-center gap-1.5'>
                        {item.local && (
                          <>
                            <span className='font-mono text-xs font-bold'>
                              {itemLabel(item)}
                            </span>
                            <Badge
                              size='xs'
                              variant={item.archived ? 'accent' : 'outlined'}
                            >
                              {STATE_LABEL[stateOf(item)]}
                            </Badge>
                          </>
                        )}
                        <Badge size='xs'>{item.category}</Badge>
                        <span className='ml-auto flex shrink-0 items-center gap-1.5 text-xs text-ink-soft'>
                          {item.screenshotUrl && (
                            <span role='img' aria-label='스크린샷 있음'>
                              <ImageIcon size={13} />
                            </span>
                          )}
                          {[
                            item.local && '로컬',
                            item.handoffs.length > 0 && 'DB',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                      <span className='line-clamp-2 text-[13px] leading-relaxed'>
                        {item.note || '(메모 없음)'}
                      </span>
                      <span className='w-full truncate text-xs text-ink-soft'>
                        {[
                          showProject && item.projectName,
                          KIND_LABEL[kindOf(item)],
                          item.page,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div
            className={cn(
              'min-h-0 min-w-0 lg:overflow-y-auto',
              !picked && 'max-lg:hidden',
            )}
          >
            <div className='border-b border-line p-2 lg:hidden'>
              <Button
                size='s'
                variant='plain'
                start={<ArrowRightIcon size={14} className='rotate-180' />}
                onClick={() => onSelectKey(null)}
              >
                목록
              </Button>
            </div>
            <ItemDetail
              key={itemCompositeKey(active)}
              item={active}
              onAction={setAction}
              onCopyPrompt={copyPrompt}
            />
          </div>
        </div>
      )}

      <ItemActionDialog
        action={action}
        onClose={() => setAction(null)}
        onConfirm={async (confirmed) => {
          await onAction(confirmed);
          setCheckedKeys(new Set());
        }}
      />
    </div>
  );
}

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
  padId,
  type ArchiveItemDetail,
  type EvidenceKind,
} from '@pinproof/shared';
import { useMemo, useState } from 'react';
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
  filterItems,
  itemCompositeKey,
  kindOf,
  type ItemFilters,
  type StatusFilter,
} from '../model/filter-items';
import { ItemActionDialog, type ItemAction } from './ItemActionDialog';
import { ItemDetail } from './ItemDetail';

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'pending', label: '대기' },
  { value: 'archived', label: '보관함' },
  { value: 'with-shot', label: '스크린샷' },
];

export interface ArchiveExplorerProps {
  items: ArchiveItemDetail[];
  showProject: boolean;
  filters: ItemFilters;
  onChangeFilters: (filters: ItemFilters) => void;
  selectedKey: string | null;
  onSelectKey: (key: string | null) => void;
  onAction: (action: ItemAction) => Promise<void>;
}

export function ArchiveExplorer({
  items,
  showProject,
  filters,
  onChangeFilters,
  selectedKey,
  onSelectKey,
  onAction,
}: ArchiveExplorerProps) {
  const toast = useToast();
  const [checkedKeys, setCheckedKeys] = useState<ReadonlySet<string>>(new Set());
  const [action, setAction] = useState<ItemAction | null>(null);

  const categories = useMemo(() => [...new Set(items.map((i) => i.category))].sort(), [items]);
  const kinds = useMemo(() => {
    const used = new Set(items.map(kindOf));
    return (Object.keys(KIND_LABEL) as EvidenceKind[]).filter((k) => used.has(k));
  }, [items]);
  const visible = useMemo(() => filterItems(items, filters), [items, filters]);
  const picked = visible.find((i) => itemCompositeKey(i) === selectedKey);
  // 넓은 화면은 목록 옆이 비지 않게 첫 항목을 보여 주고, 좁은 화면은 고른 뒤에만 상세로 바꾼다
  const active = picked ?? visible[0];

  const checked = visible.filter((i) => checkedKeys.has(itemCompositeKey(i)));
  const checkedPending = checked.filter((i) => !i.archived);
  const checkedArchived = checked.filter((i) => i.archived);

  const patch = (next: Partial<ItemFilters>) => onChangeFilters({ ...filters, ...next });

  const toggle = (key: string) =>
    setCheckedKeys((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const copyPrompt = async (item: ArchiveItemDetail) => {
    try {
      await navigator.clipboard.writeText(itemsPrompt([item.fileName], item.category));
      toast.show({ title: '프롬프트를 복사했습니다.' });
    } catch {
      toast.show({ title: '프롬프트를 복사하지 못했습니다.', color: 'danger' });
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className={cn('flex flex-col gap-3', picked && 'max-lg:hidden')}>
        <div className="flex flex-wrap gap-2">
          <TextField
            type="search"
            aria-label="항목 검색"
            placeholder="번호, 메모, 경로, 이슈, 처리 기록"
            className="w-full sm:w-auto sm:min-w-56 sm:flex-1"
            start={<SearchIcon size={14} />}
            value={filters.query}
            onChange={(e) => patch({ query: e.target.value })}
          />
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
            <Select
              aria-label="카테고리"
              className="sm:w-44"
              value={filters.category ?? ''}
              onChange={(e) => patch({ category: e.target.value || null })}
            >
              <option value="">모든 카테고리</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Select
              aria-label="유형"
              className="sm:w-32"
              value={filters.kind ?? ''}
              onChange={(e) => patch({ kind: (e.target.value || null) as EvidenceKind | null })}
            >
              <option value="">모든 유형</option>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            label="상태"
            size="s"
            fit="content"
            options={STATUS_OPTIONS}
            value={filters.status}
            onValueChange={(status) => patch({ status: status as StatusFilter })}
          />
          {filters.issue && (
            <Button
              size="s"
              variant="filled"
              end={<XIcon size={12} />}
              aria-label="이슈 필터 지우기"
              onClick={() => patch({ issue: null })}
            >
              {issueTitle(filters.issue.slice(filters.issue.indexOf('::') + 2))}
            </Button>
          )}
          {filters.date && (
            <Button
              size="s"
              variant="filled"
              end={<XIcon size={12} />}
              aria-label="날짜 필터 지우기"
              onClick={() => patch({ date: null })}
            >
              {filters.date}
            </Button>
          )}
        </div>
      </div>

      {visible.length === 0 || !active ? (
        <EmptyState
          role="status"
          className="flex-1"
          title="조건에 맞는 항목이 없습니다"
          actions={
            <Button variant="outlined" onClick={() => onChangeFilters(EMPTY_FILTERS)}>
              필터 지우기
            </Button>
          }
        />
      ) : (
        <div className="grid min-h-0 flex-1 rounded-[2px] border border-line bg-surface lg:grid-cols-[minmax(20rem,5fr)_7fr]">
          <div
            className={cn(
              'flex min-h-0 min-w-0 flex-col lg:border-r lg:border-line',
              picked && 'max-lg:hidden',
            )}
          >
            <div className="flex min-h-12 flex-wrap items-center gap-1.5 border-b border-line px-4 py-1.5">
              <label className="mr-auto inline-flex cursor-pointer items-center gap-2.5 text-xs text-ink-soft tabular-nums">
                <Checkbox
                  size="s"
                  aria-label="보이는 항목 모두 선택"
                  checked={checked.length === visible.length}
                  indeterminate={checked.length > 0 && checked.length < visible.length}
                  onChange={() =>
                    setCheckedKeys(
                      checked.length === visible.length
                        ? new Set()
                        : new Set(visible.map(itemCompositeKey)),
                    )
                  }
                />
                {checked.length > 0 ? `${checked.length}건 선택` : `${visible.length}건`}
              </label>
              {checkedPending.length > 0 && (
                <Button
                  size="s"
                  variant="outlined"
                  start={<ArchiveIcon size={13} />}
                  onClick={() => setAction({ kind: 'archive', items: checkedPending })}
                >
                  보관 {checkedPending.length}
                </Button>
              )}
              {checkedArchived.length > 0 && (
                <Button
                  size="s"
                  variant="outlined"
                  start={<RestoreIcon size={13} />}
                  onClick={() => setAction({ kind: 'restore', items: checkedArchived })}
                >
                  대기로 {checkedArchived.length}
                </Button>
              )}
              {checked.length > 0 && (
                <Button
                  size="s"
                  variant="plain"
                  color="danger"
                  start={<TrashIcon size={13} />}
                  onClick={() => setAction({ kind: 'delete', items: checked })}
                >
                  삭제 {checked.length}
                </Button>
              )}
            </div>
            <ul aria-label="항목" className="min-h-0 flex-1 divide-y divide-line lg:overflow-y-auto">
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
                      size="s"
                      className="mt-3.5"
                      aria-label={`#${padId(item.id)} 선택`}
                      checked={checkedKeys.has(key)}
                      onChange={() => toggle(key)}
                    />
                    <button
                      type="button"
                      aria-current={isActive ? 'true' : undefined}
                      onClick={() => onSelectKey(key)}
                      className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1.5 py-3 pr-4 text-left -outline-offset-2"
                    >
                      <span className="flex w-full items-center gap-1.5">
                        <span className="font-mono text-xs font-bold">#{padId(item.id)}</span>
                        <Badge size="xs" variant={item.archived ? 'accent' : 'outlined'}>
                          {item.archived ? '보관' : '대기'}
                        </Badge>
                        <Badge size="xs">{item.category}</Badge>
                        {item.screenshotUrl && (
                          <span role="img" aria-label="스크린샷 있음" className="ml-auto text-ink-soft">
                            <ImageIcon size={13} />
                          </span>
                        )}
                      </span>
                      <span className="line-clamp-2 text-[13px] leading-relaxed">
                        {item.note || '(메모 없음)'}
                      </span>
                      <span className="w-full truncate text-xs text-ink-soft">
                        {[showProject && item.projectName, KIND_LABEL[kindOf(item)], item.page]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className={cn('min-h-0 min-w-0 lg:overflow-y-auto', !picked && 'max-lg:hidden')}>
            <div className="border-b border-line p-2 lg:hidden">
              <Button
                size="s"
                variant="plain"
                start={<ArrowRightIcon size={14} className="rotate-180" />}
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

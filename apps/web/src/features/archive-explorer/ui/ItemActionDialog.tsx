import { AlertDialog, Button } from '@haekii-studio/ui-react';
import { useEffect, useState } from 'react';
import { itemLabel } from '../model/filter-items';
import type { ArchiveEntry } from '@/entities/handoff/model/archive-entry';
import { useModal } from '@/shared/ui/kit/use-modal';

export interface ItemAction {
  kind: 'archive' | 'restore' | 'delete';
  items: ArchiveEntry[];
}

const COPY = {
  archive: {
    ask: '보관할까요?',
    body: '상태를 완료로 바꾸고 .pinproof/items/archive/ 로 옮깁니다.',
    confirm: '보관',
  },
  restore: {
    ask: '대기로 되돌릴까요?',
    body: '상태를 대기로 바꾸고 .pinproof/items/ 로 옮깁니다.',
    confirm: '대기로 되돌리기',
  },
  delete: {
    ask: '삭제할까요?',
    body: '프로젝트 폴더의 항목 파일과 스크린샷을 지우며, 되돌릴 수 없습니다.',
    confirm: '삭제',
  },
} as const;

export function ItemActionDialog({
  action,
  onConfirm,
  onClose,
}: {
  action: ItemAction | null;
  onConfirm: (action: ItemAction) => Promise<void>;
  onClose: () => void;
}) {
  const ref = useModal(action !== null);
  const [busy, setBusy] = useState(false);
  // 닫히는 동안에도 글이 남아 있도록 마지막 동작을 그린다
  const [shown, setShown] = useState<ItemAction | null>(action);
  useEffect(() => {
    if (action) setShown(action);
  }, [action]);

  const copy = COPY[shown?.kind ?? 'archive'];
  const target = !shown
    ? ''
    : shown.items.length === 1
      ? `${itemLabel(shown.items[0])} 항목을`
      : `${shown.items.length}개 항목을`;

  return (
    <AlertDialog
      ref={ref}
      id="archive-item-action"
      label={`${target} ${copy.ask}`}
      describedBy="archive-item-action-body"
      onClose={onClose}
    >
      <h2>
        {target} {copy.ask}
      </h2>
      <p id="archive-item-action-body">{copy.body}</p>
      <footer>
        <Button variant="outlined" onClick={onClose}>
          취소
        </Button>
        <Button
          color={shown?.kind === 'delete' ? 'danger' : 'neutral'}
          loading={busy}
          onClick={async () => {
            if (!shown || busy) return;
            setBusy(true);
            try {
              await onConfirm(shown);
            } finally {
              setBusy(false);
              onClose();
            }
          }}
        >
          {copy.confirm}
        </Button>
      </footer>
    </AlertDialog>
  );
}

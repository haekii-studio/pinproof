import { Badge, Button, ModalDialog } from '@haekii-studio/ui-react';
import { KIND_LABEL, issueTitle, padId, type ArchiveItemDetail } from '@pinproof/shared';
import { useState, type ReactNode } from 'react';
import { useModal } from '@/shared/ui/kit/use-modal';
import { ArchiveIcon, CopyIcon, RestoreIcon, TrashIcon, XIcon } from '@/shared/ui/kit/icon';
import type { ItemAction } from './ItemActionDialog';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-semibold text-ink-soft">{title}</h3>
      {children}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-4 gap-y-0.5 sm:grid-cols-[6rem_1fr]">
      <dt className="text-ink-soft">{label}</dt>
      <dd className="min-w-0 font-mono break-all">{children}</dd>
    </div>
  );
}

const PRE = 'overflow-x-auto rounded-[2px] bg-wash p-3.5 font-mono text-xs leading-relaxed whitespace-pre-wrap';

export function ItemDetail({
  item,
  onAction,
  onCopyPrompt,
}: {
  item: ArchiveItemDetail;
  onAction: (action: ItemAction) => void;
  onCopyPrompt: (item: ArchiveItemDetail) => void;
}) {
  const [zoomed, setZoomed] = useState(false);
  const zoomRef = useModal(zoomed);
  const shotAlt = `#${padId(item.id)} 스크린샷`;

  return (
    <article className="flex flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-mono text-sm font-bold">#{padId(item.id)}</span>
          <Badge size="s" variant={item.archived ? 'accent' : 'outlined'}>
            {item.archived ? '보관' : '대기'}
          </Badge>
          <Badge size="s">{item.category}</Badge>
          {item.kind && <Badge size="s">{KIND_LABEL[item.kind]}</Badge>}
          {item.env === 'deployed' && <Badge size="s">배포 환경</Badge>}
        </div>
        <h2 className="text-lg leading-snug font-semibold">{item.note || '(메모 없음)'}</h2>
        <div className="flex flex-wrap gap-1.5">
          <Button
            size="s"
            variant={item.archived ? 'outlined' : 'accent'}
            start={item.archived ? <RestoreIcon size={13} /> : <ArchiveIcon size={13} />}
            onClick={() => onAction({ kind: item.archived ? 'restore' : 'archive', items: [item] })}
          >
            {item.archived ? '대기로 되돌리기' : '보관'}
          </Button>
          <Button
            size="s"
            variant="outlined"
            start={<CopyIcon size={13} />}
            onClick={() => onCopyPrompt(item)}
          >
            프롬프트 복사
          </Button>
          <Button
            size="s"
            variant="plain"
            color="danger"
            start={<TrashIcon size={13} />}
            onClick={() => onAction({ kind: 'delete', items: [item] })}
          >
            삭제
          </Button>
        </div>
      </header>

      {item.screenshotUrl && (
        <>
          <button
            type="button"
            aria-label="스크린샷 크게 보기"
            onClick={() => setZoomed(true)}
            className="cursor-zoom-in overflow-hidden rounded-[2px] border border-line bg-wash hover:border-line-strong"
          >
            <img src={item.screenshotUrl} alt={shotAlt} className="max-h-80 w-full object-contain" />
          </button>
          <ModalDialog
            ref={zoomRef}
            id="archive-shot"
            size="xl"
            label={shotAlt}
            onClose={() => setZoomed(false)}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm font-bold">#{padId(item.id)}</span>
              <Button
                size="s"
                variant="plain"
                aria-label="닫기"
                start={<XIcon size={15} />}
                onClick={() => setZoomed(false)}
              />
            </div>
            <img src={item.screenshotUrl} alt={shotAlt} className="max-h-[78dvh] w-full object-contain" />
          </ModalDialog>
        </>
      )}

      <dl className="flex flex-col gap-2 text-xs">
        <Fact label="프로젝트">{item.projectName}</Fact>
        <Fact label="페이지">{item.page || item.url || '-'}</Fact>
        <Fact label="담은 시각">{item.created || '-'}</Fact>
        {item.reference && <Fact label="소스 참조">{item.reference}</Fact>}
        {item.selector && <Fact label="셀렉터">{item.selector}</Fact>}
      </dl>

      {item.issueKey && (
        <Section title="이슈 묶음">
          <p className="text-sm font-semibold">{issueTitle(item.issueKey)}</p>
          {item.issueReason && <p className="text-sm text-ink-soft">{item.issueReason}</p>}
          {item.touchedFiles.length > 0 && (
            <ul aria-label="수정 파일" className="flex flex-wrap gap-1.5">
              {item.touchedFiles.map((file) => (
                <li key={file} className="rounded-[2px] bg-wash px-1.5 py-0.5 font-mono text-[11px] break-all">
                  {file}
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {item.resultMarkdown && (
        <Section title="처리 기록">
          <pre className={PRE}>{item.resultMarkdown}</pre>
        </Section>
      )}

      <details className="text-xs">
        <summary className="w-fit cursor-pointer font-semibold text-ink-soft hover:text-ink">
          원본 Markdown
        </summary>
        <pre className={`${PRE} mt-2`}>{item.rawMarkdown}</pre>
      </details>
    </article>
  );
}

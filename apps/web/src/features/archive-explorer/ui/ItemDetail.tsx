import { Badge, Button, ModalDialog } from '@haekii-studio/ui-react';
import { KIND_LABEL, issueTitle, ruleLabel } from '@pinproof/shared';
import { useState, type ReactNode } from 'react';
import type { Handoff } from '@/entities/handoff/api/pinproof-server';
import type { ArchiveEntry } from '@/entities/handoff/model/archive-entry';
import { cn } from '@/shared/lib/cn';
import { useModal } from '@/shared/ui/kit/use-modal';
import {
  ArchiveIcon,
  CopyIcon,
  RestoreIcon,
  TrashIcon,
  XIcon,
} from '@/shared/ui/kit/icon';
import { STATE_LABEL, itemLabel, stateOf } from '../model/filter-items';
import type { ItemAction } from './ItemActionDialog';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className='flex flex-col gap-2'>
      <h3 className='text-xs font-semibold text-ink-soft'>{title}</h3>
      {children}
    </section>
  );
}

function Fact({
  label,
  prose = false,
  children,
}: {
  label: string;
  /** 경로나 코드가 아니라 읽는 글이면 어절 단위로 줄을 바꾼다 */
  prose?: boolean;
  children: ReactNode;
}) {
  return (
    <div className='grid gap-x-4 gap-y-0.5 sm:grid-cols-[6rem_1fr]'>
      <dt className='text-ink-soft'>{label}</dt>
      <dd
        className={cn(
          'min-w-0',
          prose ? 'break-keep wrap-break-word' : 'font-mono break-all',
        )}
      >
        {children}
      </dd>
    </div>
  );
}

const PRE =
  'overflow-x-auto rounded-[2px] bg-wash p-3.5 font-mono text-xs leading-relaxed whitespace-pre-wrap';

/** 서버의 코드값을 화면 이름으로. 코드의 정본은 apps/server/src/fields.mjs */
const VIA_LABEL: Record<string, string> = {
  copy: '프롬프트 복사',
  background: '백그라운드',
  terminal: '터미널',
  desktop: 'Claude 앱',
};
const REJECTION_LABEL: Record<string, string> = {
  unchanged: '그대로임',
  'changed-differently': '다르게 바뀜',
  'broke-elsewhere': '다른 곳이 깨짐',
  other: '기타',
};

const rejectionText = (rejection: Handoff['previousRejection']) =>
  [
    rejection?.type && (REJECTION_LABEL[rejection.type] ?? rejection.type),
    rejection?.memo,
  ]
    .filter(Boolean)
    .join(' · ');

function HandoffRow({ handoff }: { handoff: Handoff }) {
  const { previousRejection: rejection, target, expected, verdict } = handoff;
  const how = [
    handoff.via && (VIA_LABEL[handoff.via] ?? handoff.via),
    handoff.agent,
  ];
  const aimed = [target?.tag && `<${target.tag}>`, target?.text];
  return (
    <li className='flex flex-col gap-2 border-l border-line-strong pl-3.5'>
      <p className='flex flex-wrap gap-x-2 text-xs text-ink-soft'>
        <time dateTime={handoff.at} className='font-mono'>
          {new Date(handoff.at).toLocaleString('ko-KR', {
            dateStyle: 'medium',
            timeStyle: 'short',
          })}
        </time>
        <span>{how.filter(Boolean).join(' · ')}</span>
      </p>
      <p className='text-sm leading-relaxed whitespace-pre-wrap'>
        {handoff.memo}
      </p>
      {(rejection || expected || target || verdict) && (
        <dl className='flex flex-col gap-1.5 text-xs'>
          {rejection && (
            <Fact label='앞선 반려'>{rejectionText(rejection)}</Fact>
          )}
          {/* 메모에 이미 적힌 기대는 다시 보이지 않는다 */}
          {expected && !handoff.memo.includes(expected) && (
            <Fact label='기대'>{expected}</Fact>
          )}
          {target && (
            <Fact label='대상'>{aimed.filter(Boolean).join(' ')}</Fact>
          )}
          {verdict && (
            <Fact label='검수' prose>
              {verdict.result === 'approved'
                ? '승인'
                : `반려 · ${rejectionText(verdict.rejection)}`}
            </Fact>
          )}
          {verdict?.cause && (
            <Fact label='원인' prose>
              {verdict.cause}
            </Fact>
          )}
          {verdict?.rules && (
            <Fact label='적용한 규칙'>
              {verdict.rules.length === 0
                ? '없음'
                : verdict.rules.map((rule) => (
                    <span key={ruleLabel(rule)} className='block'>
                      {ruleLabel(rule)}
                    </span>
                  ))}
            </Fact>
          )}
        </dl>
      )}
    </li>
  );
}

export function ItemDetail({
  item,
  onAction,
  onCopyPrompt,
}: {
  item: ArchiveEntry;
  onAction: (action: ItemAction) => void;
  onCopyPrompt: (item: ArchiveEntry) => void;
}) {
  const [zoomed, setZoomed] = useState(false);
  const zoomRef = useModal(zoomed);
  const shotAlt = `${itemLabel(item)} 스크린샷`;

  return (
    <article className='flex flex-col gap-6 p-4 sm:p-6'>
      <header className='flex flex-col gap-3'>
        <div className='flex flex-wrap items-center gap-1.5'>
          {item.local && (
            <>
              <span className='mr-1 font-mono text-sm font-bold'>
                {itemLabel(item)}
              </span>
              <Badge size='s' variant={item.archived ? 'accent' : 'outlined'}>
                {STATE_LABEL[stateOf(item)]}
              </Badge>
            </>
          )}
          <Badge size='s'>{item.category}</Badge>
          {item.kind && <Badge size='s'>{KIND_LABEL[item.kind]}</Badge>}
          {item.env === 'deployed' && <Badge size='s'>배포 환경</Badge>}
        </div>
        <h2 className='text-lg leading-snug font-semibold'>
          {item.note || '(메모 없음)'}
        </h2>
        {item.local && (
          <div className='flex flex-wrap gap-1.5'>
            <Button
              size='s'
              variant={item.archived ? 'outlined' : 'accent'}
              start={
                item.archived ? (
                  <RestoreIcon size={13} />
                ) : (
                  <ArchiveIcon size={13} />
                )
              }
              onClick={() =>
                onAction({
                  kind: item.archived ? 'restore' : 'archive',
                  items: [item],
                })
              }
            >
              {item.archived ? '대기로 되돌리기' : '보관'}
            </Button>
            <Button
              size='s'
              variant='outlined'
              start={<CopyIcon size={13} />}
              onClick={() => onCopyPrompt(item)}
            >
              프롬프트 복사
            </Button>
            <Button
              size='s'
              variant='plain'
              color='danger'
              start={<TrashIcon size={13} />}
              onClick={() => onAction({ kind: 'delete', items: [item] })}
            >
              삭제
            </Button>
          </div>
        )}
      </header>

      {item.screenshotUrl && (
        <>
          <button
            type='button'
            aria-label='스크린샷 크게 보기'
            onClick={() => setZoomed(true)}
            className='cursor-zoom-in overflow-hidden rounded-[2px] border border-line bg-wash hover:border-line-strong'
          >
            <img
              src={item.screenshotUrl}
              alt={shotAlt}
              className='max-h-80 w-full object-contain'
            />
          </button>
          <ModalDialog
            ref={zoomRef}
            id='archive-shot'
            size='xl'
            label={shotAlt}
            onClose={() => setZoomed(false)}
          >
            <div className='flex items-center justify-between gap-2'>
              <span className='font-mono text-sm font-bold'>
                {itemLabel(item)}
              </span>
              <Button
                size='s'
                variant='plain'
                aria-label='닫기'
                start={<XIcon size={15} />}
                onClick={() => setZoomed(false)}
              />
            </div>
            <img
              src={item.screenshotUrl}
              alt={shotAlt}
              className='max-h-[78dvh] w-full object-contain'
            />
          </ModalDialog>
        </>
      )}

      {item.local && (
        <dl className='flex flex-col gap-2 text-xs'>
          <Fact label='프로젝트'>{item.projectName}</Fact>
          <Fact label='페이지'>{item.page || item.url || '-'}</Fact>
          <Fact label='담은 시각'>{item.created || '-'}</Fact>
          {item.reference && <Fact label='소스 참조'>{item.reference}</Fact>}
          {item.selector && <Fact label='셀렉터'>{item.selector}</Fact>}
          {item.others?.map((other, i) => (
            <Fact key={i} label={`요소 ${i + 2}`}>
              {other.reference && (
                <span className='block'>{other.reference}</span>
              )}
              {other.selector && (
                <span className='block'>{other.selector}</span>
              )}
            </Fact>
          ))}
        </dl>
      )}

      {item.handoffs.length > 0 && (
        <Section title={`넘김 이력 ${item.handoffs.length}`}>
          <ol className='flex flex-col gap-4'>
            {item.handoffs.map((handoff) => (
              <HandoffRow key={handoff.id} handoff={handoff} />
            ))}
          </ol>
        </Section>
      )}

      {item.issueKey && (
        <Section title='이슈 묶음'>
          <p className='text-sm font-semibold'>{issueTitle(item.issueKey)}</p>
          {item.issueReason && (
            <p className='text-sm text-ink-soft'>{item.issueReason}</p>
          )}
          {item.touchedFiles.length > 0 && (
            <ul aria-label='수정 파일' className='flex flex-wrap gap-1.5'>
              {item.touchedFiles.map((file) => (
                <li
                  key={file}
                  className='rounded-[2px] bg-wash px-1.5 py-0.5 font-mono text-[11px] break-all'
                >
                  {file}
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {item.resultMarkdown && (
        <Section title='처리 기록'>
          <pre className={PRE}>{item.resultMarkdown}</pre>
        </Section>
      )}

      {item.local && (
        <details className='text-xs'>
          <summary className='w-fit cursor-pointer font-semibold text-ink-soft hover:text-ink'>
            원본 Markdown
          </summary>
          <pre className={`${PRE} mt-2`}>{item.rawMarkdown}</pre>
        </details>
      )}
    </article>
  );
}

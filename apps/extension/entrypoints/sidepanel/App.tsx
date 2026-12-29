import {
  ARCHIVE_NAME,
  BRAND,
  archiveUrl,
  LOGO_PATH,
  LOGO_VIEW_BOX,
} from '@pinproof/shared';
import {
  FormEvent,
  Fragment,
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Icon } from '@/components/Icon';
import { formatSize, padId, pagePath } from '@/lib/markdown';
import {
  applyTheme,
  loadTheme,
  nextTheme,
  onThemeChange,
  THEME_KEY,
  THEME_LABEL,
  ThemePref,
} from '@/lib/theme';
import {
  DEFAULT_CATEGORY,
  Evidence,
  EvidenceKind,
  ItemSummary,
  KIND_LABEL,
  progressLines,
  ProgressLine,
  RecordSummary,
  RunnerRequest,
  SEND_TARGET_LABEL,
  SEND_TARGETS,
  SendTarget,
} from '@/lib/types';
import { needsNote, REJECT_TYPES, RejectType } from '@/lib/review';
import type { StyleComparison } from '@/lib/styleDiff';
import { BuildCommit, versionLabel } from '@/lib/version';
import { ItemView, PanelModel, usePinProof } from './usePinProof';
import { useBuildUpdate } from './useBuildUpdate';
import {
  CONNECT_ERROR_TEXT,
  QUEUE_ERROR_TEXT,
  type ConnectError,
} from './useCollect';
import {
  DEFAULT_HOST,
  isInsecureHost,
  normalizeHost,
  SERVER_COMMAND,
  SERVER_CONTAINER,
  TOKEN_COMMAND,
} from '@/lib/collect';

/** wxt.config.ts 가 빌드할 때 넣는 값 */
declare const __BUILD_COMMIT__: BuildCommit;

/** 테마 설정(시스템·라이트·다크). 페이지 위 오버레이도 같은 값을 따른다 */
function useThemePref(): [ThemePref, () => void] {
  const [pref, setPref] = useState<ThemePref>('system');
  useEffect(() => {
    loadTheme().then(setPref);
    return onThemeChange(setPref);
  }, []);
  useEffect(() => applyTheme(document.documentElement, pref), [pref]);
  const cycle = () => {
    const next = nextTheme(pref);
    setPref(next);
    chrome.storage.local.set({ [THEME_KEY]: next }).catch(() => {});
  };
  return [pref, cycle];
}

export function App() {
  const bn = usePinProof();
  const theme = useThemePref();
  // 연결 직후 잠깐 찢긴 티켓이 붙는 모습을 보여 주고 나서 담기 화면으로 넘어간다
  const [sealing, setSealing] = useState(false);
  // 티켓이 사라진 직후 담기 화면이 서서히 나타나는 동안
  const [arriving, setArriving] = useState(false);
  const endSealing = (on: boolean) => {
    setSealing(on);
    if (on || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      return;
    setArriving(true);
    setTimeout(() => setArriving(false), ARRIVE_MS);
  };

  if (!bn.origin) {
    return (
      <div className='panel'>
        <Brand theme={theme} />
        {bn.sitePattern ? (
          <div className='empty'>
            <p className='empty-title'>이 사이트에서는 꺼져 있습니다</p>
            <p className='muted'>
              <span className='mono'>{new URL(bn.tabUrl).host}</span> 같은 배포
              주소는 사이트별로 켭니다. 켜면 이 탭을 새로고침하고, 연결한 로컬
              프로젝트 폴더에 기록을 쌓습니다.
            </p>
            <button className='btn primary block' onClick={bn.enableSite}>
              이 사이트에서 {BRAND} 켜기
            </button>
          </div>
        ) : (
          <div className='empty'>
            <p className='empty-title'>localhost 페이지에서 동작합니다</p>
            <p className='muted'>
              개발 중인 앱 탭(http://localhost:포트 또는 127.0.0.1)을 열면
              여기에 기록 도구가 나타납니다. 배포 주소는 그 탭에서 이 패널을
              열어 켤 수 있습니다.
            </p>
          </div>
        )}
        <PanelMeta host={bn.collect.host || null} saving={bn.saving} />
      </div>
    );
  }

  const cleanable =
    bn.connection === 'granted' &&
    (bn.archivedItems.length > 0 || bn.records.length > 0);
  return (
    <div className={`panel ${arriving ? 'arriving' : ''}`}>
      <ConnectionBar bn={bn} theme={theme} />
      {(bn.connection === 'none' || sealing) && (
        <ConnectTicket
          bn={bn}
          sealed={sealing && bn.connection === 'granted'}
          onSealing={endSealing}
        />
      )}
      {bn.pendingSaves.length > 0 && (
        <section className='pending-saves' aria-label='저장 대기 항목'>
          <h2>저장 대기 {bn.pendingSaves.length}개</h2>
          <p className='muted small'>
            자료는 이 브라우저에 보관되어 있습니다. 프로젝트 파일 저장을 다시
            시도하세요.
          </p>
          {bn.pendingSaves.map((save) => (
            <div className='pending-save' key={save.item.evidence.uid}>
              <strong>
                #{padId(save.item.id)} · {save.item.category}
              </strong>
              <p>
                {save.item.evidence.note ||
                  save.item.evidence.label ||
                  '메모 없음'}
              </p>
              {save.error && (
                <p className='muted small' role='alert'>
                  {save.error}
                </p>
              )}
              <button
                className='btn primary'
                disabled={bn.savingUids.has(save.item.evidence.uid)}
                onClick={() => bn.retrySave(save.item.evidence.uid)}
              >
                {bn.savingUids.has(save.item.evidence.uid)
                  ? '저장 중'
                  : '저장 다시 시도'}
              </button>
            </div>
          ))}
        </section>
      )}
      {!sealing &&
        bn.connection === 'granted' &&
        (bn.review.waiting.length > 0 || bn.review.undoable !== null) && (
          <ReviewTicket review={bn.review} />
        )}
      {bn.connection === 'granted' && !sealing && (
        <>
          <CategoryBar bn={bn} />
          <CategoryList bn={bn} />
          <Archive bn={bn} />
          <Folded
            title='다른 주소 항목'
            count={bn.otherItems.length}
            className='others-items'
          >
            <p className='muted small'>
              같은 폴더에 연결한 다른 주소에서 만든 대기 항목입니다. 그 주소
              탭에서 열면 고칠 수 있습니다.
            </p>
            <ItemGroup
              bn={bn}
              groups={[{ day: null, list: bn.otherItems }]}
              mode='other'
            />
          </Folded>
          <OldRecords bn={bn} />
        </>
      )}
      {/* 바닥: [정리] 버튼 위, 알림 띠 아래 — 알림이 뜨면 버튼이 그 위로 비켜난다 */}
      {(cleanable || bn.notice) && (
        <div className='panel-foot'>
          {cleanable && <Cleanup bn={bn} />}
          {bn.notice && (
            <div
              className={`notice ${bn.notice.kind}`}
              role={bn.notice.kind === 'warn' ? 'alert' : 'status'}
            >
              {bn.notice.text}
            </div>
          )}
        </div>
      )}
      <footer className='panel-end'>
        <PanelMeta host={bn.collect.host || null} saving={bn.saving} />
        <div className='end-actions'>
          <ServerConnect bn={bn} />
          {bn.connection === 'granted' &&
            bn.runnerInstalled &&
            bn.runnerLinked && (
              <span className='chip send-target'>
                <select
                  aria-label='보내는 곳'
                  title='[보내기] 로 처리할 곳'
                  value={bn.sendTarget}
                  onChange={(e) =>
                    bn.setSendTarget(e.target.value as SendTarget)
                  }
                >
                  {SEND_TARGETS.map((t) => (
                    <option key={t} value={t}>
                      {SEND_TARGET_LABEL[t]}
                    </option>
                  ))}
                </select>
                <Icon name='chevron' size={12} />
              </span>
            )}
          {bn.connection === 'granted' &&
            bn.runnerInstalled &&
            !bn.runnerLinked && (
              <button
                className='btn ghost runner-link'
                onClick={bn.linkRunner}
                disabled={bn.runnerLinking}
                aria-busy={bn.runnerLinking}
              >
                에이전트 연결
              </button>
            )}
        </div>
      </footer>
      <PanelPaste bn={bn} />
    </div>
  );
}

/**
 * 검수 대기: 에이전트가 완료로 바꿨지만 아직 승인하지 않은 항목. 번호표를 고르면 담을 때 화면이 보이고,
 * [페이지로 이동] 으로 앱 탭에서 지금 화면을 직접 본 뒤 승인(보관) 하거나 반려(대기로) 한다
 */
function ReviewTicket({ review }: { review: PanelModel['review'] }) {
  const { waiting, current, detail, busy } = review;
  const [rejecting, setRejecting] = useState(false);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    setRejecting(false);
    setZoom(false);
  }, [current]);
  return (
    <section className='cat review-ticket' aria-label='검수 대기'>
      <div className='cat-head'>
        <h2 className='cat-name'>검수 대기</h2>
        <span className='review-count'>{waiting.length}건</span>
      </div>
      {waiting.length > 0 && (
        <div
          className='review-strip'
          role='group'
          aria-label='검수할 항목 번호'
        >
          {waiting.map((s) => (
            <button
              key={s.id}
              title={s.note || '메모 없음'}
              aria-pressed={s.id === current}
              className={s.id === current ? 'now' : ''}
              onClick={() => review.select(s.id)}
            >
              {padId(s.id)}
            </button>
          ))}
        </div>
      )}
      {detail && (
        <>
          <figure
            className={`review-before ${zoom ? 'zoom' : ''}`}
            aria-label='담을 때 화면'
          >
            {detail.before && (
              <img
                src={detail.before}
                alt={`#${padId(detail.id)} 담을 때 화면`}
                title={zoom ? '작게 보기' : '크게 보기'}
                onClick={() => setZoom(!zoom)}
              />
            )}
            {detail.quote && <blockquote>{detail.quote}</blockquote>}
            {!detail.before && !detail.quote && (
              <figcaption className='muted small'>
                담을 때 찍은 화면이 없습니다.
              </figcaption>
            )}
          </figure>
          <p className={`review-note ${detail.summary.note ? '' : 'muted'}`}>
            {detail.summary.note || '메모 없음'}
          </p>
          <p className='review-meta mono'>
            <span title='담은 화면'>{detail.summary.page}</span>
            {detail.place && <span title='수정 위치'>{detail.place}</span>}
          </p>
          {detail.latest.length > 0 && (
            <p
              className='review-record small muted'
              title={detail.latest.join('\n')}
            >
              {detail.latest
                .map((line) => line.replace(/^- /, '').replaceAll('`', ''))
                .join('  ')}
            </p>
          )}
          <button
            className='btn block'
            disabled={!detail.url}
            onClick={review.open}
          >
            페이지로 이동
          </button>
          {review.comparison && <StyleChanges result={review.comparison} />}
          {rejecting ? (
            <RejectForm
              busy={busy}
              onCancel={() => setRejecting(false)}
              onSubmit={async (type, note) =>
                (await review.reject(type, note)) && setRejecting(false)
              }
            />
          ) : (
            <div className='review-acts'>
              <button
                className='btn'
                disabled={busy}
                onClick={() => setRejecting(true)}
              >
                반려
              </button>
              <button
                className='btn primary'
                disabled={busy}
                onClick={review.approve}
              >
                승인
              </button>
            </div>
          )}
        </>
      )}
      {review.undoable !== null && (
        <button
          className='btn ghost review-undo'
          disabled={busy}
          onClick={review.undo}
        >
          #{padId(review.undoable)} 판정 되돌리기
        </button>
      )}
    </section>
  );
}

/** 담을 때와 지금 화면에서 달라진 스타일 값. 판정은 사람이 한다 */
function StyleChanges({ result }: { result: StyleComparison }) {
  if (result.state === 'reading') return null;
  if (result.state === 'missing')
    return (
      <p className='review-diff small muted'>
        담은 요소를 찾지 못해 스타일을 비교하지 않았습니다.
      </p>
    );
  const { changes, width, missing } = result;
  return (
    <div className='review-diff small' role='group' aria-label='달라진 스타일'>
      {changes.length === 0 && (
        <p className='muted'>기록한 스타일 값은 그대로입니다.</p>
      )}
      {changes.length > 0 && (
        <dl>
          {changes.map((c) => (
            <div key={c.label}>
              <dt>{c.label}</dt>
              <dd className='mono'>
                <del>{c.before}</del> → <ins>{c.after}</ins>
                {c.hover && (
                  <span
                    className='muted'
                    title='담을 때 마우스를 올린 상태였던 차이일 수 있습니다'
                  >
                    {' '}
                    hover?
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {missing && (
        <p className='muted'>
          찾지 못해 비교하지 않은 요소: {missing.join(', ')}
        </p>
      )}
      {width && (
        <p className='muted'>
          화면 폭이 {width.before}px → {width.after}px 로 달라 값이 함께
          바뀌었을 수 있습니다.
        </p>
      )}
    </div>
  );
}

/** 반려 이유: 유형 하나(기타는 메모 필수)와 덧붙일 말 */
function RejectForm({
  busy,
  onCancel,
  onSubmit,
}: {
  busy: boolean;
  onCancel: () => void;
  onSubmit: (type: RejectType, note: string) => void;
}) {
  const [type, setType] = useState<RejectType | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!type) setError('반려 유형을 하나 고르세요.');
    else if (needsNote(type) && !note.trim())
      setError('기타로 반려할 때는 무엇이 문제인지 적어야 합니다.');
    else onSubmit(type, note);
  };
  return (
    <form className='review-reject' aria-label='반려 이유' onSubmit={submit}>
      <fieldset className='review-kinds' aria-label='반려 유형'>
        {REJECT_TYPES.map((name) => (
          <label key={name} className={type === name ? 'on' : ''}>
            <input
              type='radio'
              name='reject-type'
              value={name}
              checked={type === name}
              onChange={() => (setType(name), setError(''))}
            />
            {name}
          </label>
        ))}
      </fieldset>
      <input
        className='cat-input'
        aria-label='반려 메모'
        data-draft
        autoComplete='off'
        placeholder={
          type && needsNote(type) ? '무엇이 문제인지(필수)' : '덧붙일 말(선택)'
        }
        value={note}
        onChange={(e) => (setNote(e.target.value), setError(''))}
      />
      {error && (
        <p className='small review-error' role='alert'>
          {error}
        </p>
      )}
      <div className='review-acts'>
        <button type='button' className='btn' onClick={onCancel}>
          취소
        </button>
        <button type='submit' className='btn primary' disabled={busy}>
          반려하기
        </button>
      </div>
    </form>
  );
}

/**
 * PINProof 서버 연결(docs/decisions/collection.md). 기본은 미연결이고, 주소와 토큰을 넣어 연결하면
 * 넘길 때 항목의 원문을, 검수할 때 판정을 그 서버로만 보낸다. 연결하기 전에 지금 항목으로 만든 보낼 내용을 보여 준다
 */
function ServerConnect({ bn }: { bn: PanelModel }) {
  const c = bn.collect;
  const [open, setOpen] = useState(false);
  const [host, setHost] = useState(DEFAULT_HOST);
  const [token, setToken] = useState('');
  const [tokenCopy, setTokenCopy] = useState<'copied' | 'failed' | null>(null);
  const [command, setCommand] = useState<'copied' | 'failed' | null>(null);
  const [error, setError] = useState<ConnectError | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = (focusTrigger = false) => {
    setOpen(false);
    setError(null);
    setToken('');
    setCommand(null);
    setTokenCopy(null);
    if (focusTrigger) trigger.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(true);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const err = await c.connect(host, token);
    setError(err);
    if (err) return;
    setToken('');
    setCommand(null);
  };
  const copyToken = () =>
    c.copyToken().then(
      () => setTokenCopy('copied'),
      () => setTokenCopy('failed'),
    );
  useEffect(() => {
    if (!tokenCopy) return;
    const timer = setTimeout(() => setTokenCopy(null), 2000);
    return () => clearTimeout(timer);
  }, [tokenCopy]);
  const copyCommand = () =>
    navigator.clipboard.writeText(TOKEN_COMMAND).then(
      () => setCommand('copied'),
      () => setCommand('failed'),
    );
  const disconnect = async () => {
    if (
      c.queued &&
      !confirm(`보내지 못한 ${c.queued}건을 버리고 연결을 끊을까요?`)
    )
      return;
    await c.disconnect();
  };
  const typed = normalizeHost(host);
  const insecure = (target: string | null) =>
    !!target && isInsecureHost(target);
  const preview = open && !c.connected ? bn.collectPreview() : null;
  const state = !c.connected
    ? 'off'
    : !c.enabled
      ? 'paused'
      : c.queueError
        ? 'warn'
        : 'on';

  return (
    <div className='server' ref={root}>
      <button
        ref={trigger}
        className='btn ghost server-btn'
        data-state={state}
        aria-haspopup='dialog'
        aria-expanded={open}
        title={
          c.connected
            ? c.host
            : '넘긴 항목의 원문과 검수 결과를 내 PINProof 서버로 보냅니다'
        }
        onClick={() => (open ? close() : setOpen(true))}
      >
        {c.connected ? '서버' : '서버 연결'}
        {c.queued > 0 && <span className='server-count'>{c.queued}</span>}
      </button>
      {open && (
        <div
          className='cleanup-pop server-pop'
          role='dialog'
          aria-label='PINProof 서버'
        >
          <div className='cleanup-title'>{BRAND} 서버</div>
          {c.connected ? (
            <>
              <code className='server-host'>{c.host}</code>
              {insecure(c.host) && (
                <p className='cleanup-warn'>
                  http 주소라 토큰과 원문이 암호화되지 않습니다.
                </p>
              )}
              <div className='server-row'>
                <button
                  className='chip server-toggle'
                  aria-pressed={c.enabled}
                  onClick={() => void c.setEnabled(!c.enabled)}
                >
                  넘김 · 검수 보내기
                </button>
                <button
                  className='chip server-copy'
                  aria-live='polite'
                  onClick={() => void copyToken()}
                >
                  <Icon
                    name={tokenCopy === 'copied' ? 'check' : 'copy'}
                    size={11}
                  />
                  {tokenCopy === 'copied'
                    ? '복사했습니다'
                    : tokenCopy === 'failed'
                      ? '복사하지 못했습니다'
                      : '토큰 복사'}
                </button>
              </div>
              {c.queued > 0 && (
                <div className='server-queue'>
                  <p className='cleanup-note'>
                    보내지 못한 {c.queued}건
                    {c.queueError ? ` · ${QUEUE_ERROR_TEXT[c.queueError]}` : ''}
                  </p>
                  {c.enabled && (
                    <button
                      className='btn ghost'
                      onClick={() => void c.flush()}
                    >
                      다시 보내기
                    </button>
                  )}
                </div>
              )}
              {c.refused > 0 && (
                <p className='cleanup-note'>서버가 받지 않은 {c.refused}건</p>
              )}
              <button className='btn ghost' onClick={() => void disconnect()}>
                연결 끊기
              </button>
            </>
          ) : (
            <form className='server-form' onSubmit={(e) => void submit(e)}>
              <input
                className='cat-input'
                aria-label='서버 주소'
                placeholder={DEFAULT_HOST}
                value={host}
                onChange={(e) => setHost(e.target.value)}
                spellCheck={false}
              />
              <div className='server-token'>
                <input
                  className='cat-input'
                  aria-label='토큰'
                  placeholder='토큰'
                  type='password'
                  value={token}
                  autoFocus
                  onChange={(e) => setToken(e.target.value)}
                  autoComplete='off'
                />
                <button
                  className='btn ghost icon'
                  type='button'
                  aria-label='명령어 복사'
                  title='토큰을 보는 터미널 명령어 복사'
                  onClick={() => void copyCommand()}
                >
                  <Icon
                    name={command === 'copied' ? 'check' : 'copy'}
                    size={13}
                  />
                </button>
              </div>
              {command && (
                <div className='server-command' role='status'>
                  <b>
                    {command === 'copied'
                      ? '복사했습니다. 서버를 켠 컴퓨터의 터미널에 붙여 넣으세요'
                      : '복사하지 못했습니다. 아래 명령어를 서버를 켠 컴퓨터의 터미널에 넣으세요'}
                  </b>
                  <code>{TOKEN_COMMAND}</code>
                  <dl>
                    <dt>{SERVER_CONTAINER}</dt>
                    <dd>
                      컨테이너 이름. 다르면 <code>docker ps</code> 의 NAMES
                      값으로 바꿉니다
                    </dd>
                    <dt>{SERVER_COMMAND}</dt>
                    <dd>컨테이너 안의 서버 명령. 바꾸지 않습니다</dd>
                  </dl>
                </div>
              )}
              {insecure(typed) && (
                <p className='cleanup-warn'>
                  http 주소라 토큰과 원문이 암호화되지 않습니다.
                </p>
              )}
              {error && (
                <p className='cleanup-warn' role='alert'>
                  {CONNECT_ERROR_TEXT[error]}
                </p>
              )}
              {preview && (
                <details className='server-preview'>
                  <summary>보내는 내용</summary>
                  <pre>{JSON.stringify(preview, null, 2)}</pre>
                </details>
              )}
              <button
                className='btn'
                type='submit'
                disabled={c.checking || !host.trim() || !token.trim()}
                aria-busy={c.checking}
              >
                연결
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

/** 지금 쓰는 빌드를 구분하는 줄. 폴더 연결과 관계없이 패널 맨 아래에 두고, 서버를 연결했으면 위에 그 서버의 Archive 링크를 보인다 */
function PanelMeta({ host, saving }: { host: string | null; saving: boolean }) {
  const update = useBuildUpdate(saving);
  return (
    <div className='panel-meta'>
      {host && (
        <a
          className='archive-link'
          href={archiveUrl(host)}
          target='_blank'
          rel='noreferrer'
          title={`${ARCHIVE_NAME} 를 새 탭에서 엽니다`}
        >
          Archive 이동
          <Icon name='external' size={11} />
        </a>
      )}
      <div className='version-row'>
        <p className='version'>
          버전{' '}
          {versionLabel(chrome.runtime.getManifest().version, __BUILD_COMMIT__)}
        </p>
        {update.ready && (
          <button
            className='btn version-apply'
            onClick={() => void update.apply()}
            title={`${BRAND} 를 다시 켜고 개발 화면 탭을 새로고침합니다. 패널은 닫힙니다`}
          >
            새 버전 적용
          </button>
        )}
      </div>
      {update.blocked && (
        <p className='version-blocked' role='alert'>
          {update.blocked}
        </p>
      )}
    </div>
  );
}

/** 입력칸 밖에서 ⌘V 하면(패널에 포커스가 있을 때) 바로 증거로 담는다 */
function PanelPaste({ bn }: { bn: PanelModel }) {
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (!e.clipboardData || bn.connection !== 'granted') return;
      if (
        t &&
        (t.closest('input, textarea, [contenteditable="true"], .paste-zone') ||
          t.isContentEditable)
      )
        return;
      e.preventDefault();
      bn.addPasted(e.clipboardData);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [bn]);
  return null;
}

/** 익스텐션 아이콘과 같은 여우 꼬리 핀. 잉크 단색(currentColor) */
function PinLogo({ size = 18 }: { size?: number }) {
  return (
    <svg
      className='pin-logo'
      viewBox={LOGO_VIEW_BOX}
      width={size}
      height={size}
      aria-hidden='true'
    >
      <path fill='currentColor' fillRule='evenodd' d={LOGO_PATH} />
    </svg>
  );
}

/** 접고 펼치는 곳의 화살표. 접혀 있으면 아래, 펼치면 위(CSS 가 돌린다) */
function Chevron() {
  return <Icon name='chevron' size={14} className='chev' />;
}

/** 제목 글자는 Chrome 사이드 패널 머리가 이미 보여주므로 아이콘만 둔다 */
function Brand({ theme }: { theme: [ThemePref, () => void] }) {
  return (
    <header className='brand'>
      <PinLogo />
      <ThemeButton theme={theme} />
    </header>
  );
}

const THEME_ICON: Record<ThemePref, ReactNode> = {
  system: (
    <>
      <rect x='2' y='3' width='12' height='8' rx='1.3' />
      <path d='M6 13.5h4M8 11v2.5' />
    </>
  ),
  light: (
    <>
      <circle cx='8' cy='8' r='2.8' />
      <path d='M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1' />
    </>
  ),
  dark: <path d='M13 9.6A5.6 5.6 0 1 1 6.4 3a4.6 4.6 0 0 0 6.6 6.6z' />,
};

/** 테마 전환: 시스템 설정 → 라이트 → 다크 */
function ThemeButton({
  theme: [pref, cycle],
}: {
  theme: [ThemePref, () => void];
}) {
  const label = `테마: ${THEME_LABEL[pref]} · 누르면 ${THEME_LABEL[nextTheme(pref)]}`;
  return (
    <button
      className='theme-btn'
      onClick={cycle}
      title={label}
      aria-label={label}
      data-theme-pref={pref}
    >
      <svg
        width='14'
        height='14'
        viewBox='0 0 16 16'
        fill='none'
        stroke='currentColor'
        strokeWidth='1.5'
        strokeLinecap='round'
        strokeLinejoin='round'
        aria-hidden='true'
      >
        {THEME_ICON[pref]}
      </svg>
    </button>
  );
}

function ConnectionBar({
  bn,
  theme,
}: {
  bn: PanelModel;
  theme: [ThemePref, () => void];
}) {
  const host = bn.origin!.replace(/^https?:\/\//, '');
  return (
    <section className='conn'>
      <div className='conn-row'>
        <PinLogo size={16} />
        <span className='mono'>{host}</span>
        <span className='arrow'>→</span>
        {bn.connection === 'none' ? (
          <span className='muted'>프로젝트 폴더 미연결</span>
        ) : (
          <span className='folder' title='연결된 프로젝트 폴더'>
            {bn.folderName || '(연결된 폴더)'}
          </span>
        )}
        <span
          className={`dot ${bn.connection}`}
          title={bn.connection === 'granted' ? '연결됨' : '권한 필요'}
        />
        <ThemeButton theme={theme} />
      </div>
      {bn.sitePattern && (
        <p className='site-on muted small'>
          직접 켠 사이트입니다 ·{' '}
          <button
            className='link'
            onClick={bn.disableSite}
            title={`이 사이트에서 ${BRAND} 를 끄고 탭을 새로고침합니다`}
          >
            끄기
          </button>
        </p>
      )}
      {bn.connection === 'prompt' && (
        <div className='conn-actions'>
          <button className='btn primary' onClick={bn.reconnect}>
            폴더 다시 연결
          </button>
          <button className='btn ghost' onClick={bn.disconnect}>
            다른 폴더
          </button>
        </div>
      )}
      {bn.connection === 'granted' && bn.legacy && (
        <div className='wf-update'>
          <span>
            이전 이름의 폴더 <code>.bugnotes/</code>가 있습니다.{' '}
            <code>.pinproof/</code>로 옮길까요?
          </span>
          <button className='btn primary' onClick={bn.moveLegacy}>
            옮기기
          </button>
        </div>
      )}
      {bn.connection === 'granted' && bn.workflow && (
        <div className='wf-update'>
          <span>
            처리 절차(<code>WORKFLOW.md</code>) 새 버전 v{bn.workflow.latest}이
            있습니다 · 현재 v{bn.workflow.current}
          </span>
          <button className='btn primary' onClick={bn.upgradeWorkflow}>
            업데이트
          </button>
        </div>
      )}
    </section>
  );
}

/** 러너 설정의 에이전트 이름을 화면 이름으로 */
function agentLabel(name?: string): string {
  return !name || name === 'claude' ? 'Claude Code' : name;
}

/** 찢긴 결: 3px 마다 두 사인파를 겹친 잔잔한 높낮이(±1.6px 안). 매번 같은 모양 */
function tearLine(w: number, y0: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let x = 0, k = 0; x < w; x += 3, k++)
    pts.push([x, y0 + Math.sin(k * 1.7) * 0.7 + Math.sin(k * 0.45) * 0.9]);
  pts.push([
    w,
    y0 + Math.sin(pts.length * 1.7) * 0.7 + Math.sin(pts.length * 0.45) * 0.9,
  ]);
  return pts;
}
/** 연결 뒤 티켓이 붙고 결이 오른쪽부터 점선으로 바뀌고 잠깐 머문 뒤 흐려지며 사라지는 데 걸리는 시간. style.css 의 붙기 단계와 맞춘다 */
const SEAL_MS = 2100;
/** 티켓이 사라진 뒤 담기 화면이 서서히 나타나는 시간. style.css 의 .panel.arriving 과 맞춘다 */
const ARRIVE_MS = 600;

function useSize<T extends HTMLElement>(): [
  React.RefObject<T | null>,
  { w: number; h: number },
] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setSize({ w: el.offsetWidth, h: el.offsetHeight }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

/**
 * 폴더를 연결하기 전 화면: 절취선 없는 작은 티켓이 가로로 찢겨 아랫부분이 조금 떨어져 있다.
 * 연결하면 아랫부분이 제자리로 돌아와 붙고(sealed) 붙은 자리만 연한 선으로 남은 뒤 담기 화면으로 넘어간다.
 * 담기 화면 티켓들의 점선은 이렇게 찢겼다 붙은 자국이라는 이야기다
 */
function ConnectTicket({
  bn,
  sealed,
  onSealing,
}: {
  bn: PanelModel;
  sealed: boolean;
  onSealing: (on: boolean) => void;
}) {
  const [withRunner, setWithRunner] = useState(true);
  const [headRef, head] = useSize<HTMLDivElement>();
  const [bodyRef, body] = useSize<HTMLDivElement>();
  const W = head.w;
  const H = head.h;
  const B = body.h;
  const path = (list: [number, number][]) =>
    list.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' ');
  const top = tearLine(W, H);
  const bot = tearLine(W, 0);
  const first = (l: [number, number][]) => l[0][1];
  const last = (l: [number, number][]) => l[l.length - 1][1];
  const connect = async () => {
    onSealing(true);
    const ok = await bn.connect(bn.runnerInstalled && withRunner);
    if (!ok) return onSealing(false);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => onSealing(false), still ? 0 : SEAL_MS);
  };
  return (
    <section
      className={`connect-ticket ${sealed ? 'sealed' : ''}`}
      aria-label='프로젝트 폴더 연결'
    >
      <div className='ct'>
        <div className='ct-head' ref={headRef}>
          {W > 0 && (
            <svg
              className='ct-shape'
              width={W}
              height={H + 4}
              aria-hidden='true'
            >
              <path
                className='ct-fill'
                d={`M0,0 L${W},0 ${path([...top].reverse()).replace('M', 'L')} Z`}
              />
              <path
                className='ct-edge'
                d={`M0,${first(top)} L0,0 L${W},0 L${W},${last(top)}`}
              />
              <path className='ct-tear' d={path(top)} />
            </svg>
          )}
          <span className='ct-icon'>
            <svg
              viewBox='0 0 24 24'
              width='22'
              height='22'
              fill='none'
              stroke='currentColor'
              strokeWidth='1.75'
              strokeLinecap='round'
              strokeLinejoin='round'
              aria-hidden='true'
            >
              <path d='M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z' />
            </svg>
          </span>
          <div>
            <h2 className='ct-title'>프로젝트 폴더를 연결하세요</h2>
            <p className='ct-sub'>담은 항목은 이 폴더에 md 파일로 쌓입니다.</p>
          </div>
        </div>
        <div className='ct-body' ref={bodyRef}>
          {W > 0 && (
            <svg className='ct-shape' width={W} height={B} aria-hidden='true'>
              <path
                className='ct-fill'
                d={`${path(bot)} L${W},${B} L0,${B} Z`}
              />
              <path
                className='ct-edge'
                d={`M0,${first(bot)} L0,${B} L${W},${B} L${W},${last(bot)}`}
              />
              <path className='ct-tear' d={path(bot)} />
            </svg>
          )}
          {/* 붙은 뒤 찢긴 결을 오른쪽부터 지우며 그려지는 절취선(담기 화면 티켓과 같은 점선 · 반원 홈) */}
          <span className='ct-perf' aria-hidden='true' />
          <ul className='ct-tree mono'>
            <li className='ct-root'>내-프로젝트/</li>
            <li>
              <span className='ct-branch'>├</span>
              <b>.pinproof/</b>
              <span className='ct-pill make'>새로 만듦</span>
            </li>
            <li>
              <span className='ct-branch'>└</span>
              .git/info/exclude
              <span className='ct-pill'>한 줄 추가</span>
            </li>
          </ul>
          <p className='ct-keep'>
            <code>.gitignore</code> 는 그대로
          </p>
          {bn.runnerInstalled && (
            <label className={`ct-agent ${withRunner ? '' : 'off'}`}>
              <input
                type='checkbox'
                checked={withRunner}
                onChange={(e) => setWithRunner(e.target.checked)}
                aria-label='에이전트도 연결'
              />
              <span className='ct-box' aria-hidden='true'>
                <Icon name='check' size={11} />
              </span>
              <span>
                <span className='ct-agent-name'>에이전트도 연결</span>
                <span className='ct-agent-sub'>
                  {agentLabel(bn.runnerAgent)} 에게 바로 보냅니다
                </span>
              </span>
              <span className='ct-agent-icons' aria-hidden='true'>
                <span>
                  <Icon name='copy' size={12} />
                </span>
                <span className='primary'>
                  <Icon name='send' size={12} />
                </span>
              </span>
            </label>
          )}
          <button
            className='btn primary block ct-go'
            onClick={connect}
            tabIndex={sealed ? -1 : undefined}
          >
            프로젝트 폴더 연결
          </button>
        </div>
      </div>
    </section>
  );
}

/**
 * 지금 담을 카테고리. 바구니 아이콘 + 직접 만든 드롭다운:
 * 줄마다 고르기 · 이름 바꾸기(연필) · 삭제(휴지통), 맨 아래 + 새 카테고리. 기본 카테고리는 바꾸거나 지울 수 없다.
 * 이름 바꾸기·새로 만들기는 목록 안에서 그 줄이 입력칸으로 바뀐다.
 */
function CategoryBar({ bn }: { bn: PanelModel }) {
  const [open, setOpen] = useState(false);
  /** 입력 중인 줄: 새 카테고리(add) 또는 이름을 바꿀 카테고리 */
  const [edit, setEdit] = useState<
    null | { kind: 'add' } | { kind: 'rename'; from: string }
  >(null);
  const [name, setName] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const names = bn.categories.includes(bn.category)
    ? bn.categories
    : [...bn.categories, bn.category];

  const close = (focusTrigger = false) => {
    setOpen(false);
    setEdit(null);
    if (focusTrigger) trigger.current?.focus();
  };
  // 바깥을 누르면 닫는다
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const startEdit = (
    next: { kind: 'add' } | { kind: 'rename'; from: string },
  ) => {
    setEdit(next);
    setName(next.kind === 'rename' ? next.from : '');
  };
  const submit = async () => {
    if (!edit || !name.trim()) return;
    if (edit.kind === 'add') await bn.addCategory(name);
    else await bn.renameCategory(edit.from, name);
    close(true);
  };
  const pick = (c: string) => {
    bn.setCategory(c);
    close(true);
  };
  /** 열려 있을 때 ↑↓ 로 줄 사이를 옮기고, Esc 는 입력 중이면 입력만, 아니면 목록을 닫는다(드롭다운 버튼에 포커스가 있어도) */
  const onMenuKey = (e: ReactKeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (edit) setEdit(null);
      else close(true);
      return;
    }
    if (edit || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    const items = [
      ...(root.current?.querySelectorAll<HTMLButtonElement>(
        '.cat-menu .cat-opt-pick, .cat-menu .cat-add',
      ) ?? []),
    ];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      e.key === 'ArrowDown'
        ? (at + 1) % items.length
        : (at - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  const editor = (label: string, action: string) => (
    <form
      className='cat-edit'
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <input
        className='cat-input'
        autoFocus
        value={name}
        placeholder={edit?.kind === 'add' ? '예: UI·UX 개선' : ''}
        aria-label={label}
        onChange={(e) => setName(e.target.value)}
      />
      <button className='btn primary' type='submit' disabled={!name.trim()}>
        {action}
      </button>
    </form>
  );

  return (
    <div className='cat-bar' ref={root} onKeyDown={onMenuKey}>
      <button
        ref={trigger}
        className='cat-trigger'
        aria-haspopup='true'
        aria-expanded={open}
        aria-label={`담을 곳: ${bn.category}`}
        title='담을 곳'
        data-value={bn.category}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(e) => {
          if (!open && e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            requestAnimationFrame(() =>
              root.current
                ?.querySelector<HTMLButtonElement>(
                  '.cat-opt.current .cat-opt-pick',
                )
                ?.focus(),
            );
          }
        }}
      >
        <span className='cat-trigger-name'>{bn.category}</span>
        <Chevron />
      </button>
      {bn.pageSize && (
        <span className='page-size' title='화면 크기'>
          {bn.pageSize.width} × {bn.pageSize.height}
        </span>
      )}
      {open && (
        <div className='cat-menu'>
          <ul>
            {names.map((c) =>
              edit?.kind === 'rename' && edit.from === c ? (
                <li key={c} className='cat-opt editing'>
                  {editor('바꿀 이름', '바꾸기')}
                </li>
              ) : (
                <li
                  key={c}
                  className={`cat-opt ${c === bn.category ? 'current' : ''}`}
                >
                  <button
                    className='cat-opt-pick'
                    aria-current={c === bn.category ? 'true' : undefined}
                    onClick={() => pick(c)}
                  >
                    <span className='cat-opt-check'>
                      {c === bn.category && <Icon name='check' size={14} />}
                    </span>
                    <span className='cat-opt-name'>{c}</span>
                  </button>
                  {c !== DEFAULT_CATEGORY && (
                    <>
                      <button
                        className='cat-opt-icon'
                        aria-label={`"${c}" 이름 바꾸기`}
                        title='이름 바꾸기'
                        onClick={() => startEdit({ kind: 'rename', from: c })}
                      >
                        <Icon name='pencil' size={14} />
                      </button>
                      <button
                        className='cat-opt-icon danger'
                        aria-label={`"${c}" 삭제`}
                        title='삭제 — 한 번 묻고, 대기 항목이 있으면 함께 지웁니다'
                        onClick={() => bn.deleteCategory(c)}
                      >
                        <Icon name='trash' size={14} />
                      </button>
                    </>
                  )}
                </li>
              ),
            )}
          </ul>
          <div className='cat-menu-foot'>
            {edit?.kind === 'add' ? (
              editor('새 카테고리 이름', '만들기')
            ) : (
              <button
                className='cat-add'
                onClick={() => startEdit({ kind: 'add' })}
              >
                <Icon name='plus' size={14} />새 카테고리
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * 펼친 줄은 목록 전체에서 하나만. 방금 담은 항목은 새로 들어올 때 한 번 펼친다
 * (사용자가 접은 뒤 다른 변화로 다시 열리지 않게 이미 처리한 항목은 기억한다)
 */
function useOneOpen(
  fresh: number | null,
  ids: number[],
): [number | null, (id: number) => void] {
  const [openId, setOpenId] = useState<number | null>(null);
  const handled = useRef<number | null>(null);
  const hasFresh = fresh !== null && ids.includes(fresh);
  useEffect(() => {
    if (hasFresh && fresh !== handled.current) {
      handled.current = fresh;
      setOpenId(fresh);
    }
  }, [hasFresh, fresh]);
  return [openId, (id) => setOpenId((cur) => (cur === id ? null : id))];
}

/** 이 주소의 대기 항목을 카테고리별로. 담는 중인 카테고리가 맨 위, 나머지는 항목이 있는 것만 */
function CategoryList({ bn }: { bn: PanelModel }) {
  const byCat = new Map<string, ItemView[]>();
  for (const v of [...bn.items].sort((a, b) => a.summary.id - b.summary.id)) {
    const list = byCat.get(v.summary.category) ?? [];
    list.push(v);
    byCat.set(v.summary.category, list);
  }
  // 목록에 없는 카테고리(지운 뒤 되돌린 항목 등)도 항목이 있으면 보인다
  const names = [
    ...new Set([bn.category, ...bn.categories, ...byCat.keys()]),
  ].filter((n) => n === bn.category || byCat.has(n));
  const freshId =
    bn.items.find((v) => v.item && v.item.evidence.uid === bn.freshUid)?.summary
      .id ?? null;
  const [openId, toggle] = useOneOpen(
    freshId,
    bn.items.map((v) => v.summary.id),
  );
  return (
    <>
      {names.map((n) => (
        <CategorySection
          key={n}
          bn={bn}
          name={n}
          views={byCat.get(n) ?? []}
          openId={openId}
          toggle={toggle}
        />
      ))}
    </>
  );
}

/** 보내기 버튼의 설명(보내는 곳마다) */
const SEND_HINT: Record<SendTarget, (scope: string, agent: string) => string> =
  {
    background: (scope, agent) => `${scope} ${agent}에게 보냅니다`,
    terminal: (scope) => `${scope} 터미널의 Claude 로 엽니다`,
    desktop: (scope) => `${scope} Claude 앱의 새 세션으로 엽니다`,
  };

/** 저장하는 동안 꺼 둔 버튼의 안내. 스피너는 style.css 의 [aria-busy] 가 그린다 */
const SAVING_HINT = '저장하는 중입니다. 끝나면 누를 수 있습니다';

function CategorySection(props: {
  bn: PanelModel;
  name: string;
  views: ItemView[];
  openId: number | null;
  toggle: (id: number) => void;
}) {
  const { bn, name, views } = props;
  const current = name === bn.category;
  const fresh = views.filter((v) => !v.summary.sent).length;
  const saving = bn.categorySaving(name, views);
  // 보낼 수 있으면 [복사] 옆에 [보내기] 를 더하고, 둘 다 아이콘으로 줄인다. 처리 중 표시는 백그라운드로 보낸 요청에만 있다
  const runner = bn.sendReady;
  const pending = bn.runnerReady ? bn.runnerPending(name) : undefined;
  const [watching, setWatching] = useState(false);
  const agent = bn.sendAgent;
  const empty = views.length === 0;
  const scope =
    fresh > 0 ? `아직 넘기지 않은 ${fresh}건을` : '대기 항목 전부를';
  const copyHint = saving
    ? SAVING_HINT
    : empty
      ? '담은 항목이 없어 복사할 것이 없습니다'
      : `${scope} 프롬프트로 복사합니다`;
  const sendHint = saving
    ? SAVING_HINT
    : pending
      ? `${agent}가 처리하고 있습니다 · 눌러서 진행 보기`
      : empty
        ? '담은 항목이 없어 보낼 것이 없습니다'
        : SEND_HINT[bn.sendTarget](scope, agent);
  // 검수할 항목이 있으면 진한 버튼은 검수 쪽 하나만 둔다
  const strong = current && bn.review.waiting.length === 0 ? 'primary' : '';
  return (
    <section className={`cat ${current ? 'current' : ''}`}>
      <div className='cat-head'>
        <span className='cat-name'>{name}</span>
        <span className='count'>{views.length}</span>
        {!current && (
          <button
            className='link'
            onClick={() => bn.setCategory(name)}
            title='페이지에서 담는 항목이 이 카테고리로 갑니다'
          >
            여기에 담기
          </button>
        )}
        {runner ? (
          <span className='cat-acts'>
            <button
              className='btn icon cat-copy'
              disabled={empty || saving}
              aria-busy={saving || undefined}
              onClick={() => bn.copyCategory(name)}
              title={copyHint}
              aria-label='프롬프트 복사'
            >
              <Icon name='copy' size={15} />
            </button>
            <button
              className={`btn icon cat-send ${strong}`}
              disabled={empty || saving}
              aria-busy={saving || !!pending || undefined}
              aria-expanded={pending ? watching : undefined}
              onClick={() =>
                pending ? setWatching(!watching) : bn.sendCategory(name)
              }
              title={sendHint}
              aria-label={
                pending ? `${agent} 진행 보기` : `${agent}에게 보내기`
              }
            >
              <Icon name='send' size={15} />
            </button>
          </span>
        ) : (
          <button
            className={`btn cat-copy ${strong}`}
            disabled={empty || saving}
            aria-busy={saving || undefined}
            onClick={() => bn.copyCategory(name)}
            title={copyHint}
            aria-label={
              fresh > 0 || empty
                ? `프롬프트 복사${fresh > 0 ? ` (새 ${fresh})` : ''}`
                : '프롬프트 다시 복사'
            }
          >
            프롬프트
            <Icon name='copy' size={13} />
            {fresh > 0 && <span className='fresh-count'>(+{fresh})</span>}
          </button>
        )}
      </div>
      {pending && watching && <AgentProgress bn={bn} request={pending} />}
      {current && <PasteZone bn={bn} />}
      {views.length > 0 && (
        <div className='ev-list'>
          {views.map((v) => (
            <ItemRow
              key={v.summary.id}
              bn={bn}
              view={v}
              mode='mine'
              open={props.openId === v.summary.id}
              onToggle={() => props.toggle(v.summary.id)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * 처리 중인 요청의 진행. 실행 로그를 2초마다 다시 읽어 최근 줄을 보여 준다.
 * [터미널에서 열기] 는 같은 진행을 터미널 새 창으로 열고, 거기서 Ctrl+C 로 멈춰 에이전트에게 직접 지시할 수 있다.
 */
function AgentProgress(props: { bn: PanelModel; request: RunnerRequest }) {
  const { bn, request } = props;
  const read = bn.readRequestLog;
  const [lines, setLines] = useState<ProgressLine[]>([]);
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      const text = await read(request).catch(() => '');
      if (!stop) setLines(progressLines(text, 160).slice(-PROGRESS_LINES));
    };
    void tick();
    const timer = window.setInterval(tick, 2000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
    // 요청 파일은 주기마다 새 객체로 읽히므로 id · 로그 · 상태가 바뀔 때만 다시 건다
  }, [read, request.id, request.log, request.state]);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [lines]);
  return (
    <div className='agent-live'>
      <ol
        ref={listRef}
        className='agent-lines'
        aria-label={`${request.agent ?? '에이전트'} 진행`}
        aria-live='polite'
      >
        {lines.length === 0 ? (
          <li className='muted'>
            {request.state === 'queued'
              ? '차례를 기다리는 중입니다.'
              : '시작하는 중입니다.'}
          </li>
        ) : (
          lines.map((l, i) => (
            <li key={i} className={`line ${l.kind}`}>
              {l.tool && <span className='tool mono'>{l.tool}</span>}
              {l.text}
            </li>
          ))
        )}
      </ol>
      {bn.runnerInstalled && (
        <div className='agent-acts'>
          <button
            className='chip'
            onClick={() => bn.stopRunnerRequest(request)}
            title='에이전트를 멈춥니다. 항목은 대기로 남아 다시 보낼 수 있습니다'
          >
            <Icon name='stop' size={13} />
            멈추기
          </button>
          <button
            className='chip'
            onClick={() => bn.openRunnerTerminal(request)}
            title='같은 진행을 터미널 새 창으로 엽니다. Ctrl+C 로 멈추고 직접 지시할 수 있습니다'
          >
            <Icon name='terminal' size={13} />
            터미널에서 열기
          </button>
        </div>
      )}
    </div>
  );
}

/** 진행 보기에 남기는 최근 줄 수 */
const PROGRESS_LINES = 30;

/** 클립보드 이미지·텍스트를 ⌘V로 붙여넣거나 파일을 끌어다 놓아 증거로 담는 곳 */
function PasteZone({ bn }: { bn: PanelModel }) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={`paste-zone ${over ? 'over' : ''}`}
      tabIndex={0}
      role='button'
      aria-label='클립보드 자료 붙여넣기'
      onPaste={(e) => {
        e.preventDefault();
        e.stopPropagation();
        bn.addPasted(e.clipboardData);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        bn.addPasted(e.dataTransfer);
      }}
    >
      여기를 클릭하고
      <br />
      스크린샷·텍스트 <kbd>Cmd</kbd> + <kbd>V</kbd>
      <br />
      ·
      <br />
      이미지 드래그 앤 드롭
    </div>
  );
}

function evidenceSummary(e: Evidence): string {
  if (e.kind === 'paste')
    return e.pastedText
      ? `"${e.pastedText.replace(/\s+/g, ' ').slice(0, 80)}"`
      : e.screenshot
        ? '이미지'
        : '';
  if (e.kind === 'network') {
    const reqs = e.requests ?? [];
    const fail = reqs.filter((r) => r.status === 0 || r.status >= 400).length;
    return `호출 ${reqs.length}건${fail ? ` · 실패 ${fail}` : ''}`;
  }
  if (e.kind === 'text') return `"${e.quote?.exact.trim().slice(0, 80) ?? ''}"`;
  if (e.kind === 'region') return '';
  if (e.table)
    return `헤더 ${e.table.headers.length}개 · 보이는 행 ${e.table.visibleRows}`;
  return e.text ? `"${e.text.slice(0, 80)}"` : '(텍스트 없음)';
}

function componentLine(ev: Pick<Evidence, 'component'>): string | null {
  const c = ev.component;
  if (!c) return null;
  const chain = c.chain.length ? `in ${c.chain.slice(0, 3).join(' › ')}` : '';
  const src = c.source ? `${c.source}${c.sourceApprox ? ' 근처' : ''}` : '';
  return [chain, src].filter(Boolean).join(' · ') || null;
}

function PageLine({ ev }: { ev: Evidence }) {
  return (
    <div className='target-page' title={ev.url}>
      <span className='mono'>{pagePath(ev.url)}</span>
      {ev.pageTitle && (
        <span className='target-page-title'>· {ev.pageTitle}</span>
      )}
    </div>
  );
}

/** 담은 대상이 무엇인지: 요소 이름(태그 + 글자/aria-label) 또는 영역 · 붙여넣기, 그 글자, 페이지 */
function Target({ ev }: { ev: Evidence }) {
  if (ev.kind === 'paste') {
    return (
      <div className='target'>
        {ev.screenshot && (
          <img
            className='paste-img'
            src={ev.screenshot}
            alt='붙여넣은 이미지'
          />
        )}
        {ev.pastedText && (
          <pre className='paste-text'>{ev.pastedText.slice(0, 600)}</pre>
        )}
        <PageLine ev={ev} />
      </div>
    );
  }
  if (ev.kind === 'region') {
    return (
      <div className='target'>
        <div className='target-name'>
          {ev.rect?.width}×{ev.rect?.height} · 안쪽 요소{' '}
          {ev.children?.length ?? 0}개
        </div>
        {ev.regionTexts && ev.regionTexts.length > 0 && (
          <div className='target-texts' title={ev.regionTexts.join(' · ')}>
            {ev.regionTexts.join(' · ')}
          </div>
        )}
        <PageLine ev={ev} />
      </div>
    );
  }
  if (ev.others?.length) {
    return (
      <div className='target'>
        {[ev, ...ev.others].map((e, i) => (
          <div key={i} className='target-name mono'>
            {i + 1} &lt;{e.label ?? e.tag}&gt;
          </div>
        ))}
        <PageLine ev={ev} />
      </div>
    );
  }
  const sum = evidenceSummary(ev);
  return (
    <div className='target'>
      {ev.kind !== 'network' && (
        <div className='target-name mono'>&lt;{ev.label ?? ev.tag}&gt;</div>
      )}
      {sum && <div className='sum'>{sum}</div>}
      <PageLine ev={ev} />
    </div>
  );
}

/** 에이전트가 쓰는 위치 정보: 컴포넌트 · 소스 위치, selector, 영역 안쪽 요소 */
function TargetMeta({ ev }: { ev: Evidence }) {
  if (ev.kind === 'region') {
    if (!ev.children?.length) return null;
    return (
      <div className='ev-meta'>
        {ev.children.slice(0, 3).map((c, i) => (
          <div key={i} className='target-sel mono'>
            &lt;{c.tag}&gt; {c.text}
          </div>
        ))}
      </div>
    );
  }
  if (ev.others?.length) {
    return (
      <div className='ev-meta'>
        {[ev, ...ev.others].map((e, i) => (
          <div key={i} className='target-sel mono' title={e.selector}>
            {i + 1} {componentLine(e) ?? e.selector}
          </div>
        ))}
      </div>
    );
  }
  const comp = componentLine(ev);
  if (!comp && !ev.selector) return null;
  return (
    <div className='ev-meta'>
      {ev.selector && (
        <div className='target-sel mono' title={ev.selector}>
          {ev.selector}
        </div>
      )}
      {comp && <div className='target-comp mono'>{comp}</div>}
    </div>
  );
}

/** 한 줄 목록에 보일 "무엇을 담았나" */
function rowWhat(e: Evidence): { text: string; bad?: number } {
  if (e.kind === 'network') {
    const reqs = e.requests ?? [];
    const failed = reqs.find((r) => r.status === 0 || r.status >= 400);
    const first = failed ?? reqs[0];
    const path = first ? new URL(first.url).pathname : '';
    return {
      text: `${first?.method ?? ''} ${path}${reqs.length > 1 ? ` 외 ${reqs.length - 1}건` : ''}`,
      bad: failed ? failed.status || 0 : undefined,
    };
  }
  if (e.kind === 'paste')
    return {
      text: e.pastedText
        ? `"${e.pastedText.replace(/\s+/g, ' ').slice(0, 60)}"`
        : '이미지',
    };
  if (e.kind === 'text')
    return {
      text: `"${e.quote?.exact.replace(/\s+/g, ' ').trim().slice(0, 60) ?? ''}"`,
    };
  if (e.kind === 'region')
    return { text: `${e.rect?.width}×${e.rect?.height}` };
  const name = `<${e.label ?? e.tag}>`;
  if (e.others?.length) return { text: `${name} 외 ${e.others.length}개` };
  return {
    text: e.text
      ? `${name} "${e.text.replace(/\s+/g, ' ').slice(0, 40)}"`
      : name,
  };
}

/** 번호 배지: 페이지에 마커가 있는 항목은 하늘색으로 채우고, 마커가 없는 항목(네트워크·붙여넣기)은 테두리만 */
function Num({ id, kind }: { id: number; kind?: EvidenceKind }) {
  const onPage = kind !== 'network' && kind !== 'paste';
  return (
    <span
      className={`num ${onPage ? '' : 'outline'}`}
      title={`#${padId(id)} · ${onPage ? '페이지에 마커가 있는 항목' : '페이지 마커 없음'}`}
    >
      {id}
    </span>
  );
}

/** 편집용 원본이 없을 때(다른 주소·다른 브라우저에서 만든 항목) 파일 요약으로 보여줄 "무엇을 담았나" */
function summaryWhat(s: ItemSummary): string {
  return s.page ?? '';
}

function hostOf(app?: string): string {
  return app ? app.replace(/^https?:\/\//, '') : '';
}

/**
 * 항목 한 줄. 머리는 파일 요약으로 늘 그리고, 펼친 내용은 이 브라우저에 편집용 원본이 있을 때만 자세히.
 * mine: 이 주소의 대기 항목(메모·옮기기·복사·삭제) / other: 다른 주소의 대기 항목(읽기 전용) / archived: 보관함(되돌리기·삭제)
 */
function ItemRow(props: {
  bn: PanelModel;
  view: ItemView;
  mode: 'mine' | 'other' | 'archived';
  open: boolean;
  onToggle: () => void;
}) {
  const { bn, mode, open } = props;
  const { summary: s, item } = props.view;
  const ev = item?.evidence ?? null;
  const fresh = !!ev && ev.uid === bn.freshUid;
  const [shot, setShot] = useState(false);
  // 에이전트가 연결돼 있으면 [복사] 옆에 [보내기] 를 더하고 둘 다 아이콘으로 줄인다(카테고리 머리와 같은 규칙)
  const runner = mode === 'mine' && bn.sendReady;
  const pending =
    mode === 'mine' && bn.runnerReady ? bn.runnerPendingItem(s.id) : undefined;
  // 보낸 처리가 미완료(권한 거부 · 질문) · 실패로 끝났고 이 항목은 완료되지 않았다. 러너가 꺼져 있어도 보여 준다
  const stopped =
    mode === 'mine' && !pending ? bn.runnerStoppedItem(s.id) : undefined;
  const [watching, setWatching] = useState(false);
  const agent = bn.sendAgent;
  const rowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (fresh)
      rowRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [fresh]);
  const what = ev ? rowWhat(ev) : { text: summaryWhat(s) };
  const kind = ev?.kind ?? s.kind;
  const route = ev ? pagePath(ev.url) : (s.page ?? '');
  const note = ev ? ev.note : s.note;
  const editable = mode === 'mine' && !!item;
  const saving = bn.itemSaving(s);
  return (
    <div
      ref={rowRef}
      className={`ev item ${s.kind ?? ''} ${fresh ? 'fresh' : ''} ${open ? 'open' : ''}`}
    >
      <div className='ev-row'>
        <button
          className='ev-head'
          aria-expanded={open}
          onClick={() => {
            if (!open && ev && mode === 'mine') bn.locate(ev);
            props.onToggle();
          }}
          title={
            open ? '접기' : '펼치기 · 이 페이지에 있으면 마커를 반짝입니다'
          }
        >
          <Num id={s.id} kind={s.kind} />
          <span className='kind'>{kind ? KIND_LABEL[kind] : '항목'}</span>
          <span className='row-main'>
            {what.bad !== undefined && (
              <span className='code-bad'>{what.bad || 'ERR'}</span>
            )}
            {note ? (
              <span className='memo'>{note}</span>
            ) : (
              <span className='what mono' title={what.text}>
                {what.text}
              </span>
            )}
          </span>
          {mode !== 'mine' ? (
            <span className='tag'>{s.category}</span>
          ) : stopped ? (
            <span
              className={`tag stopped ${stopped.state}`}
              title={
                stopped.state === 'failed'
                  ? `처리 실패: ${stopped.error ?? ''}`
                  : stopped.handedOff
                    ? '터미널로 넘겼습니다'
                    : stopped.stopped
                      ? '패널에서 멈췄습니다'
                      : '에이전트가 끝났지만 이 항목을 완료하지 않았습니다'
              }
            >
              {stopped.state === 'failed'
                ? '실패'
                : stopped.stopped
                  ? '멈춤'
                  : '미완료'}
            </span>
          ) : (
            s.sent && (
              <span
                className='tag sent'
                title={`${s.sent.replace('T', ' ')}에 프롬프트로 넘김`}
              >
                넘김
              </span>
            )
          )}
          {route && (
            <span className='route mono' title={route}>
              {route}
            </span>
          )}
        </button>
        {mode === 'mine' && (
          <button
            className='ev-del'
            disabled={saving}
            aria-busy={saving || undefined}
            onClick={() => bn.removeItem(s.id, false)}
            title={saving ? SAVING_HINT : '이 항목 삭제'}
            aria-label='이 항목 삭제'
          >
            ✕
          </button>
        )}
      </div>
      {open && (
        <div className='ev-body'>
          {editable ? (
            <textarea
              className='ev-note'
              rows={1}
              value={ev!.note}
              placeholder='메모 (선택)'
              onKeyDown={(e) => {
                // 항목 md 에 한 줄로 들어가는 메모라 Enter 로 줄을 나누지 않는다(긴 글은 칸 안에서 자동 줄바꿈)
                if (e.key === 'Enter' && !e.nativeEvent.isComposing)
                  e.preventDefault();
              }}
              onChange={(e) =>
                bn.updateNote(s.id, e.target.value.replace(/\s*\n\s*/g, ' '))
              }
            />
          ) : (
            note && <div className='ev-memo'>{note}</div>
          )}
          {ev ? (
            <>
              {shot && ev.screenshot ? (
                <img
                  className='shot'
                  src={ev.screenshot}
                  alt='스크린샷'
                  onClick={() => setShot(false)}
                  title='작게 보기'
                />
              ) : (
                <div
                  className={`ev-evidence ${ev.screenshot && ev.kind !== 'paste' ? 'with-thumb' : ''}`}
                >
                  {ev.screenshot && ev.kind !== 'paste' && (
                    <img
                      className='thumb'
                      src={ev.screenshot}
                      alt='스크린샷'
                      onClick={() => setShot(true)}
                      title='스크린샷 크게 보기'
                    />
                  )}
                  <Target ev={ev} />
                </div>
              )}
              {ev.kind === 'network' && (
                <details className='net'>
                  <summary>
                    <Chevron />
                    호출 목록
                  </summary>
                  {(ev.requests ?? []).map((r, i) => (
                    <div key={i} className='net-row mono'>
                      <span
                        className={
                          r.status === 0 || r.status >= 400 ? 'bad' : ''
                        }
                      >
                        {r.status || 'ERR'}
                      </span>{' '}
                      {r.method} {new URL(r.url).pathname} ·{' '}
                      {formatSize(r.size)}
                    </div>
                  ))}
                </details>
              )}
              <TargetMeta ev={ev} />
            </>
          ) : (
            <div className='target'>
              {s.page && (
                <div className='target-page'>
                  <span className='mono'>{s.page}</span>
                </div>
              )}
              <p className='muted small'>
                {mode === 'other'
                  ? `${hostOf(s.app)} 에서 만든 항목입니다. 그 주소 탭에서 열면 고칠 수 있습니다.`
                  : `자세한 내용은 .pinproof/items/${mode === 'archived' ? 'archive/' : ''}${s.fileName} 에 있습니다.`}
              </p>
            </div>
          )}
          {stopped &&
            (stopped.message || stopped.error || stopped.resumeCommand) && (
              <div className='agent-stop'>
                {stopped.state === 'failed' && stopped.error && (
                  <p className='agent-error'>{stopped.error}</p>
                )}
                {stopped.message && (
                  <pre
                    className='agent-msg'
                    aria-label={`${stopped.agent ?? agent}의 마지막 말`}
                  >
                    {stopped.message}
                  </pre>
                )}
                {stopped.resumeCommand && (
                  <span className='agent-stop-acts'>
                    <button
                      className='chip resume'
                      onClick={() => bn.openRunnerTerminal(stopped)}
                      title={stopped.resumeCommand}
                    >
                      <Icon name='terminal' size={13} />
                      터미널에서 이어 열기
                    </button>
                    {bn.runnerInstalled && stopped.agent === 'claude' && (
                      <button
                        className='chip resume-desktop'
                        onClick={() =>
                          bn.openRunnerTerminal(stopped, 'desktop')
                        }
                        title='같은 세션을 Claude 앱에서 이어 엽니다'
                      >
                        Claude 앱에서 이어 열기
                      </button>
                    )}
                  </span>
                )}
              </div>
            )}
          <div className='ev-actions'>
            {editable && bn.categories.length > 1 && (
              <span className='chip move' aria-busy={saving || undefined}>
                <select
                  className='move-to'
                  disabled={saving}
                  value={s.category}
                  aria-label='카테고리 옮기기'
                  title={
                    saving
                      ? SAVING_HINT
                      : '다른 카테고리를 고르면 바로 옮깁니다'
                  }
                  onChange={(e) => bn.moveItemTo(s.id, e.target.value)}
                >
                  {bn.categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <Icon name='chevron' size={12} />
              </span>
            )}
            {mode === 'archived' ? (
              <>
                <button
                  className='chip'
                  onClick={() => bn.restoreItem(s.id)}
                  title='다시 대기 항목으로'
                >
                  <Icon name='back' size={13} />
                  되돌리기
                </button>
                <button
                  className='chip danger'
                  onClick={() => bn.removeItem(s.id, true)}
                >
                  <Icon name='trash' size={13} />
                  삭제
                </button>
              </>
            ) : (
              <span className='ev-pass'>
                {mode === 'mine' && ev?.selector && (
                  <button
                    className='go-page'
                    onClick={() => bn.goTo(ev)}
                    title='이 항목을 담은 화면으로 가서 그 요소를 찾아 반짝입니다'
                  >
                    페이지 이동
                  </button>
                )}
                <button
                  className='btn icon item-copy'
                  disabled={saving}
                  aria-busy={saving || undefined}
                  onClick={() => bn.copyItem(s.id)}
                  title={
                    saving ? SAVING_HINT : '이 항목만 프롬프트로 복사합니다'
                  }
                  aria-label='프롬프트 복사'
                >
                  <Icon name='copy' size={13} />
                </button>
                {runner && (
                  <button
                    className='btn icon primary item-send'
                    disabled={saving}
                    aria-busy={saving || !!pending || undefined}
                    aria-expanded={pending ? watching : undefined}
                    onClick={() =>
                      pending ? setWatching(!watching) : bn.sendItem(s.id)
                    }
                    title={
                      saving
                        ? SAVING_HINT
                        : pending
                          ? `${agent}가 처리하고 있습니다 · 눌러서 진행 보기`
                          : SEND_HINT[bn.sendTarget]('이 항목만', agent)
                    }
                    aria-label={
                      pending ? `${agent} 진행 보기` : `${agent}에게 보내기`
                    }
                  >
                    <Icon name='send' size={13} />
                  </button>
                )}
              </span>
            )}
          </div>
          {pending && watching && <AgentProgress bn={bn} request={pending} />}
          <div className='ev-dates'>
            발견 {s.created ? shortStamp(s.created) : '—'} ·{' '}
            {s.sent ? `넘김 ${shortStamp(s.sent)}` : '넘기기 전'}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * 아래쪽 접힌 구역(보관함 · 다른 주소 항목 · 이전 기록). 비어 있으면 그리지 않는다.
 * 머리: [화살표 제목 개수] 가 접고 펴는 버튼, action(전체 삭제 등)은 접혀 있어도 오른쪽 끝에 보인다
 */
function Folded(props: {
  title: string;
  count: number;
  className?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  if (props.count === 0) return null;
  return (
    <section className={`section ${props.className ?? ''}`}>
      <div className={`section-bar ${open ? 'open' : ''}`}>
        <button
          className='section-head'
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span className='section-title'>
            <Chevron />
            {props.title}
          </span>
          <span className='count'>{props.count}</span>
        </button>
        {props.action}
      </div>
      {open && props.children}
    </section>
  );
}

// ---------- 날짜 (frontmatter 의 'YYYY-MM-DDTHH:MM') ----------

/** 시각 문자열의 날짜(YYYY-MM-DD). 형식이 아니거나 없으면 null */
function dayOf(stamp?: string): string | null {
  return stamp?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
}

function localDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const thisYear = () => String(new Date().getFullYear());

/** 펼친 줄에 보일 시각: 올해면 10/24 14:05, 아니면 2025/10/24 14:05 */
function shortStamp(stamp: string): string {
  const m = stamp.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2}))?/);
  if (!m) return stamp;
  const date = `${m[1] === thisYear() ? '' : `${m[1]}/`}${m[2]}/${m[3]}`;
  return m[4] ? `${date} ${m[4]}` : date;
}

/** 묶음 제목: 10월 26일(올해가 아니면 연도도) */
function dayLabel(day: string): string {
  const [y, mo, d] = day.split('-');
  return `${y === thisYear() ? '' : `${y}년 `}${Number(mo)}월 ${Number(d)}일`;
}

type Period = 'all' | 'today' | '7d' | '30d';
const PERIODS: [Period, string][] = [
  ['all', '전체 기간'],
  ['today', '오늘'],
  ['7d', '최근 7일'],
  ['30d', '최근 30일'],
];
const PERIOD_LABEL = Object.fromEntries(PERIODS) as Record<Period, string>;

/** 기간 안에 드는 날짜인지(오늘 포함 N일). 날짜가 없으면 기간을 고른 때는 빠진다 */
function inPeriod(day: string | null, p: Period): boolean {
  if (p === 'all') return true;
  const start = new Date();
  start.setDate(start.getDate() - (p === 'today' ? 0 : p === '7d' ? 6 : 29));
  return !!day && day >= localDay(start);
}

interface DayGroup<T> {
  /** null = 날짜 없음(넘기지 않음 등) */
  day: string | null;
  list: T[];
}

/** 날짜별로 묶는다. 최근 날짜부터, 날짜가 없는 것은 맨 뒤 하나로 */
function byDay<T>(list: T[], day: (t: T) => string | null): DayGroup<T>[] {
  const groups = new Map<string | null, T[]>();
  for (const t of list) {
    const k = day(t);
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  return [...groups]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : b.localeCompare(a)))
    .map(([day, list]) => ({ day, list }));
}

function DayHead({ label, count }: { label: string; count: number }) {
  return (
    <div className='day-head'>
      {label}
      <span className='count'>{count}</span>
    </div>
  );
}

/** 필터 하나(작은 선택 칸). 기본값이 아니면 진하게 보여 걸려 있음을 알린다 */
function FilterSelect<T extends string>(props: {
  label: string;
  value: T;
  init: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <select
      className={`filter-select ${props.value !== props.init ? 'on' : ''}`}
      aria-label={props.label}
      title={props.label}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value as T)}
    >
      {props.options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}

/** 필터에 맞는 것이 없을 때: 걸린 조건과 [조건 지우기] */
function FilterEmpty({
  conds,
  onClear,
}: {
  conds: string[];
  onClear: () => void;
}) {
  return (
    <p className='muted small filter-empty'>
      {conds.join(' · ')}에 맞는 항목이 없습니다.{' '}
      <button className='link' onClick={onClear}>
        조건 지우기
      </button>
    </p>
  );
}

type Basis = 'sent' | 'created';
const BASIS_LABEL: Record<Basis, string> = {
  sent: '넘김일',
  created: '발견일',
};

/**
 * 보관함: 카테고리 × 기간을 함께 거르고(교집합) 남은 항목을 날짜별로 묶는다.
 * 기간과 묶음은 같은 기준 날짜(넘김일·발견일)를 쓴다. 필터는 패널이 열려 있는 동안 유지(구역을 접어도)
 */
function Archive({ bn }: { bn: PanelModel }) {
  const [cat, setCat] = useState('');
  const [basis, setBasis] = useState<Basis>('sent');
  const [period, setPeriod] = useState<Period>('all');
  const views = bn.archivedItems;
  // 보관함에 실제로 있는 카테고리만(목록 순서 먼저). 고른 카테고리의 항목이 없어지면 전체로 본다
  const cats = [
    ...new Set([...bn.categories, ...views.map((v) => v.summary.category)]),
  ].filter((c) => views.some((v) => v.summary.category === c));
  const picked = cats.includes(cat) ? cat : '';
  const dayOfView = (v: ItemView) =>
    dayOf(basis === 'sent' ? v.summary.sent : v.summary.created);
  const shown = views.filter(
    (v) =>
      (!picked || v.summary.category === picked) &&
      inPeriod(dayOfView(v), period),
  );
  const clear = () => {
    setCat('');
    setPeriod('all');
  };
  return (
    <Folded
      title='보관함'
      count={views.length}
      className='archive'
      action={
        <button
          className='btn'
          onClick={bn.clearArchive}
          title='보관함 항목을 모두 지웁니다 — 한 번 묻습니다'
        >
          보관함 비우기
        </button>
      }
    >
      <div className='filters'>
        <FilterSelect
          label='카테고리'
          value={picked}
          init=''
          options={[
            ['', '모든 카테고리'],
            ...cats.map((c): [string, string] => [c, c]),
          ]}
          onChange={setCat}
        />
        <FilterSelect
          label='기준 날짜'
          value={basis}
          init='sent'
          options={Object.entries(BASIS_LABEL) as [Basis, string][]}
          onChange={setBasis}
        />
        <FilterSelect
          label='기간'
          value={period}
          init='all'
          options={PERIODS}
          onChange={setPeriod}
        />
      </div>
      <p className='muted small'>
        검수에서 승인한 항목이 여기로 옮겨집니다. 되돌리면 다시 대기 항목이
        되고, 삭제하기 전까지 <code>.pinproof/items/archive/</code>에 남습니다.
      </p>
      {shown.length === 0 ? (
        <FilterEmpty
          conds={[
            picked,
            period !== 'all' && `${BASIS_LABEL[basis]} ${PERIOD_LABEL[period]}`,
          ].filter((c): c is string => !!c)}
          onClear={clear}
        />
      ) : (
        <ItemGroup
          bn={bn}
          groups={byDay(shown, dayOfView)}
          mode='archived'
          empty={basis === 'sent' ? '넘기지 않음' : '날짜 없음'}
        />
      )}
    </Folded>
  );
}

type CleanTarget = 'archive' | 'records';

/**
 * 오른쪽 아래 [정리]: 보관함 · 이전 기록을 지운다(대기 항목은 대상이 아님).
 * 기간(시작일 ~ 종료일, 양 끝 포함)은 고를 수도 있다: 비우면 전부, 한쪽만 고르면 그날부터 / 그날까지.
 * 보관함은 넘김일·발견일, 이전 기록은 만든 날짜 기준. 날짜를 하나라도 고르면 날짜가 없는 항목은 빠진다.
 * 종료일이 시작일보다 앞서면 경고하고 지우지 않는다.
 * 보관함은 카테고리를 여러 개 고를 수 있다(처음엔 모두 켜짐, 끈 것만 빠짐).
 * 바깥 클릭·Esc 로 닫고(Esc 는 버튼으로 포커스), 지우면 닫는다(확인을 취소하면 그대로). 닫으면 기간도 비운다
 */
function Cleanup({ bn }: { bn: PanelModel }) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<CleanTarget>('archive');
  const [basis, setBasis] = useState<Basis>('sent');
  /** 지울 기간(YYYY-MM-DD). 비우면 그쪽 끝이 열린다 */
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  /** 끈 카테고리(보관함). 새로 생긴 카테고리는 기본으로 포함되게 켠 것이 아니라 끈 것을 기억한다 */
  const [off, setOff] = useState<Set<string>>(new Set());
  /** 지우는 중에는 삭제 버튼을 꺼서 두 번 지우지 않게 */
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = (focusTrigger = false) => {
    setOpen(false);
    setFrom('');
    setTo('');
    setOff(new Set());
    if (focusTrigger) trigger.current?.focus();
  };
  // 바깥을 누르면 닫고, Esc 는 포커스가 어디 있든 닫는다(버튼으로 포커스)
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(true);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const targets: [CleanTarget, string][] = [];
  if (bn.archivedItems.length) targets.push(['archive', '보관함']);
  if (bn.records.length) targets.push(['records', '이전 기록']);
  // 고른 곳이 비면 남은 곳으로
  const cur = targets.some(([t]) => t === target) ? target : targets[0][0];
  const archived = bn.archivedItems.map((v) => v.summary);
  // 보관함에 실제로 있는 카테고리(목록 순서 먼저)
  const cats = [
    ...new Set([...bn.categories, ...archived.map((s) => s.category)]),
  ].filter((c) => archived.some((s) => s.category === c));
  const onCats = cats.filter((c) => !off.has(c));
  const toggleCat = (c: string) =>
    setOff((o) => {
      const n = new Set(o);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });
  const dayOfItem = (s: ItemSummary) =>
    dayOf(basis === 'sent' ? s.sent : s.created);
  const ranged = !!from || !!to;
  /** 종료일이 시작일보다 앞섬(같은 날은 그 하루) */
  const reversed = !!from && !!to && to < from;
  const inRange = (day: string | null) =>
    !reversed &&
    (!ranged || (!!day && (!from || day >= from) && (!to || day <= to)));
  const inCats = archived.filter((s) => !off.has(s.category));
  const items =
    cur === 'archive' ? inCats.filter((s) => inRange(dayOfItem(s))) : [];
  const recs =
    cur === 'records'
      ? bn.records.filter((r) => inRange(dayOf(r.created)))
      : [];
  const count = items.length + recs.length;
  const undated =
    cur === 'archive'
      ? inCats.filter((s) => !dayOfItem(s)).length
      : bn.records.filter((r) => !dayOf(r.created)).length;
  const span =
    from && to
      ? `${dayLabel(from)} ~ ${dayLabel(to)}`
      : from
        ? `${dayLabel(from)}부터`
        : to
          ? `${dayLabel(to)}까지`
          : '';
  /** 확인 창 앞머리: 넘김일 기준 9월 1일 ~ 10월 26일 / 전체 기간 */
  const scope = ranged
    ? `${cur === 'archive' ? BASIS_LABEL[basis] : '만든 날짜'} 기준 ${span}`
    : '전체 기간';

  const remove = async () => {
    setBusy(true);
    const done =
      cur === 'archive'
        ? await bn.removeArchived(
            items,
            `${scope} 보관함 항목 ${count}개${onCats.length < cats.length ? `(${onCats.join(', ')})` : ''}를 삭제할까요?`,
          )
        : await bn.removeRecords(
            recs,
            `${scope} 이전 기록 ${count}개를 삭제할까요?`,
          );
    setBusy(false);
    if (done) close(true);
  };

  return (
    <div className='cleanup' ref={root}>
      <button
        ref={trigger}
        className='cleanup-btn'
        aria-haspopup='dialog'
        aria-expanded={open}
        title='보관함 · 이전 기록을 지웁니다(기간 · 카테고리로 좁힐 수 있음)'
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Icon name='trash' size={14} />
        정리
      </button>
      {/* 버튼 뒤에 두어 Tab 이 버튼에서 창으로 이어진다(화면에서는 버튼 위에 뜸) */}
      {open && (
        <div className='cleanup-pop' role='dialog' aria-label='기간으로 정리'>
          <div className='cleanup-title'>기간으로 정리</div>
          <div className='filters'>
            <FilterSelect
              label='정리할 곳'
              value={cur}
              init={cur}
              options={targets}
              onChange={setTarget}
            />
            {cur === 'archive' ? (
              <FilterSelect
                label='기준 날짜'
                value={basis}
                init={basis}
                options={Object.entries(BASIS_LABEL) as [Basis, string][]}
                onChange={setBasis}
              />
            ) : (
              <span className='filter-label'>만든 날짜 기준</span>
            )}
          </div>
          {cur === 'archive' && cats.length > 1 && (
            <div className='cleanup-cats' role='group' aria-label='카테고리'>
              {cats.map((c) => (
                <button
                  key={c}
                  className='chip'
                  aria-pressed={!off.has(c)}
                  title={c}
                  onClick={() => toggleCat(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          )}
          <div className='cleanup-range'>
            <input
              type='date'
              className='filter-select'
              aria-label='시작일 (선택)'
              aria-invalid={reversed}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
            <span className='filter-label'>~</span>
            <input
              type='date'
              className='filter-select'
              aria-label='종료일 (선택)'
              aria-invalid={reversed}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          {reversed ? (
            <p className='cleanup-warn' role='alert'>
              종료일이 시작일보다 앞섭니다. 기간을 다시 고르세요
            </p>
          ) : (
            <p className='cleanup-note' role='status'>
              {cur === 'archive' && onCats.length === 0
                ? '카테고리를 하나 이상 고르세요'
                : ranged
                  ? `이 기간에 ${count}건`
                  : `기간을 고르지 않아 전체 ${count}건`}
              {ranged &&
                undated > 0 &&
                ` · ${cur === 'archive' && basis === 'sent' ? '넘기지 않은' : '날짜 없는'} ${undated}건은 기간에 들지 않습니다`}
            </p>
          )}
          <button
            className='btn primary'
            disabled={count === 0 || busy}
            onClick={remove}
          >
            {count ? `${count}건 삭제` : '삭제'}
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * 보관함·다른 주소 항목처럼 대기 목록 밖의 항목들. 묶음마다 번호 내림차순, 펼치기는 전체에서 하나만.
 * empty(날짜 없는 묶음의 제목)를 주면 묶음마다 제목을 단다(보관함). 없으면 목록만(다른 주소 항목)
 */
function ItemGroup(props: {
  bn: PanelModel;
  groups: DayGroup<ItemView>[];
  mode: 'other' | 'archived';
  empty?: string;
}) {
  const { bn, groups, mode } = props;
  const [openId, toggle] = useOneOpen(
    null,
    groups.flatMap((g) => g.list.map((v) => v.summary.id)),
  );
  return (
    <>
      {groups.map((g) => (
        <Fragment key={g.day ?? '-'}>
          {props.empty && (
            <DayHead
              label={g.day ? dayLabel(g.day) : props.empty}
              count={g.list.length}
            />
          )}
          <div className='ev-list'>
            {[...g.list]
              .sort((a, b) => b.summary.id - a.summary.id)
              .map((v) => (
                <ItemRow
                  key={v.summary.id}
                  bn={bn}
                  view={v}
                  mode={mode}
                  open={openId === v.summary.id}
                  onToggle={() => toggle(v.summary.id)}
                />
              ))}
          </div>
        </Fragment>
      ))}
    </>
  );
}

/** 카테고리 이전의 기록(이슈 단위). 읽기 전용: 프롬프트 복사 · 보관 · 삭제만. 만든 날짜로 기간을 거르고 날짜별로 묶는다 */
function OldRecords({ bn }: { bn: PanelModel }) {
  const [period, setPeriod] = useState<Period>('all');
  const shown = bn.records.filter((r) => inPeriod(dayOf(r.created), period));
  return (
    <Folded
      title='이전 기록'
      count={bn.records.length}
      className='records'
      action={
        <button
          className='btn'
          onClick={bn.clearRecords}
          title='이전 기록을 보관한 것까지 모두 지웁니다 — 한 번 묻습니다'
        >
          이전 기록 모두 삭제
        </button>
      }
    >
      <div className='filters'>
        <span className='filter-label'>만든 날짜</span>
        <FilterSelect
          label='기간(만든 날짜)'
          value={period}
          init='all'
          options={PERIODS}
          onChange={setPeriod}
        />
      </div>
      <p className='muted small'>
        카테고리로 바뀌기 전의 기록입니다. 읽기만 되고, 새 항목은 위 카테고리에
        쌓입니다.
      </p>
      {shown.length === 0 ? (
        <FilterEmpty
          conds={[`만든 날짜 ${PERIOD_LABEL[period]}`]}
          onClear={() => setPeriod('all')}
        />
      ) : (
        byDay(shown, (r) => dayOf(r.created)).map((g) => (
          <Fragment key={g.day ?? '-'}>
            <DayHead
              label={g.day ? dayLabel(g.day) : '날짜 없음'}
              count={g.list.length}
            />
            {[...g.list]
              .sort(
                (a, b) =>
                  Number(a.archived) - Number(b.archived) || b.id - a.id,
              )
              .map((r) => (
                <RecordRow key={`${r.archived}-${r.id}`} r={r} bn={bn} />
              ))}
          </Fragment>
        ))
      )}
    </Folded>
  );
}

function RecordRow({ r, bn }: { r: RecordSummary; bn: PanelModel }) {
  const other = !!r.app && r.app !== bn.origin;
  return (
    <div className={`rec ${other ? 'other' : ''}`}>
      <div className='rec-main'>
        <span className='mono strong'>#{padId(r.id)}</span>
        <span className='rec-title'>{r.title || '(제목 없음)'}</span>
        <span className='rec-meta'>
          {r.type} · 증거 {r.evidenceCount}
          {r.archived && ' · 보관함'}
          {r.hasResult && <span className='done'> · 처리 기록 있음</span>}
          {other && <span className='mono'> · {hostOf(r.app)}</span>}
        </span>
      </div>
      <div className='rec-actions'>
        <button
          onClick={() => bn.copyRecord(r.fileName, r.archived)}
          title='프롬프트 복사'
        >
          복사
        </button>
        <button onClick={() => bn.archive(r)}>
          {r.archived ? '되돌리기' : '보관'}
        </button>
        <button
          className='danger'
          onClick={() => bn.removeRecord(r.id, r.title, r.archived)}
        >
          삭제
        </button>
      </div>
    </div>
  );
}

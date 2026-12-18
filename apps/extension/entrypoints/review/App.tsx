import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { padId } from '@/lib/markdown';
import { Compare } from './Compare';
import { Group, GROUPS, needsNote, REJECT_TYPES, RejectType, Review, ReviewItem, useReview } from './useReview';

const GROUP_LABEL: Record<Group, string> = { same: '변화 없음', check: '직접 확인', changed: '바뀜' };
/** 항목이 많으면 번호표를 낮춰 한 화면에 더 보이게 한다 */
const DENSE_COUNT = 20;

const numberOf = (id: number) => `#${padId(id)}`;

export function App({ origin }: { origin: string }) {
  const review = useReview(origin);
  const { state, items, item, verdicts } = review;
  const [rejecting, setRejecting] = useState(false);
  const [peeking, setPeeking] = useState(false);
  const [recordOpen, setRecordOpen] = useState(false);
  const [aiming, setAiming] = useState(false);
  const judged = !!item && verdicts.has(item.id);

  // 다른 항목으로 넘어가면 항목마다의 화면 상태를 접는다
  const itemId = item?.id;
  useEffect(() => {
    setRejecting(false);
    setPeeking(false);
    setRecordOpen(false);
  }, [itemId, judged]);
  useEffect(() => {
    const off = () => setPeeking(false);
    window.addEventListener('blur', off);
    return () => window.removeEventListener('blur', off);
  }, []);

  const move = (step: 1 | -1) => {
    const at = items.findIndex((i) => i.id === itemId);
    const next = at === -1 ? (step > 0 ? items[0] : items.at(-1)) : items[Math.min(items.length - 1, Math.max(0, at + step))];
    if (next) review.select(next.id);
  };
  useKeys({
    rejecting,
    peekable: !!item?.before && !!item.after,
    canJudge: !!item && !judged && !review.busy,
    onPeek: setPeeking,
    onMove: move,
    onApprove: review.approve,
    onReject: () => setRejecting(true),
    onCancel: () => setRejecting(false),
    onUndo: review.undo,
  });

  if (state !== 'ready') return <Blocked review={review} origin={origin} />;
  if (items.length === 0) {
    return (
      <main className="blank">
        <h1>검수할 항목이 없습니다</h1>
        <p>에이전트가 항목을 완료로 바꾸면 사이드 패널의 검수 대기에 나타납니다.</p>
      </main>
    );
  }
  return (
    <main className="review">
      <Rail review={review} aiming={aiming} />
      <section className="ticket" aria-label={item ? `${numberOf(item.id)} 항목` : '검수 결과'}>
        {item ? (
          <>
            <Compare key={item.id} item={item} peeking={peeking} onPeek={setPeeking} />
            <div className="band">
              {recordOpen && (
                <div className="fold" id="record">
                  <RecordText lines={item.record} />
                </div>
              )}
              {rejecting && <RejectForm initial={item.group === 'same' ? '그대로임' : null} onSubmit={review.reject} />}
              <Judge review={review} item={item} rejecting={rejecting} setRejecting={setRejecting} recordOpen={recordOpen} setRecordOpen={setRecordOpen} />
            </div>
          </>
        ) : (
          <Finished review={review} />
        )}
      </section>
      <div className="rail-keys" title="위아래 화살표로 항목을 옮깁니다">
        <kbd>↑</kbd>
        <kbd>↓</kbd>
      </div>
      <footer className="foot">
        <span className={`said ${review.message.warn ? 'warn' : ''}`} role="status">
          {review.message.text}
        </span>
        {review.canUndo && (
          <button className="btn flat" disabled={review.busy} onClick={review.undo}>
            되돌리기 <kbd>Z</kbd>
          </button>
        )}
        <span className="left">{review.waiting.length > 0 && `${review.waiting.length}건 남음`}</span>
        {review.waiting.length > 0 && (
          <button
            className="btn"
            disabled={review.sweepable.length === 0 || review.busy}
            title="변화 없음과 직접 확인 항목은 남겨 둡니다"
            onClick={review.approveAll}
            onPointerEnter={() => setAiming(true)}
            onPointerLeave={() => setAiming(false)}
            onFocus={() => setAiming(true)}
            onBlur={() => setAiming(false)}
          >
            {review.sweepable.length ? `바뀐 항목 ${review.sweepable.length}건 모두 승인` : '모두 승인할 바뀐 항목 없음'}
          </button>
        )}
      </footer>
    </main>
  );
}

/** 번호표 줄: 지금 번호만 티켓에 붙어 있고, 판정한 번호는 줄에서 빠진다. 번호 옆에 메모를 띄운다 */
function Rail({ review: { items, item, verdicts, select }, aiming }: { review: Review; aiming: boolean }) {
  const [tip, setTip] = useState<{ item: ReviewItem; top: number } | null>(null);
  const now = useRef<HTMLButtonElement>(null);
  const currentId = item?.id;
  useEffect(() => {
    // Chrome 은 Promise 를 돌려준다. 그대로 반환하면 React 가 정리 함수로 부른다
    void now.current?.scrollIntoView({ block: 'nearest' });
  }, [currentId]);
  const show = (target: ReviewItem) => (e: { currentTarget: HTMLElement }) => {
    const box = e.currentTarget.getBoundingClientRect();
    setTip({ item: target, top: box.top + box.height / 2 });
  };
  const hide = () => setTip(null);
  return (
    <nav className={`rail ${items.length > DENSE_COUNT ? 'dense' : ''} ${aiming ? 'aim' : ''}`} aria-label="검수 항목" onScroll={hide}>
      {GROUPS.map((group) => {
        const list = items.filter((i) => i.group === group);
        if (!list.length) return null;
        return (
          <div className="rail-group" key={group} role="group" aria-label={GROUP_LABEL[group]}>
            <div className="rail-name">{GROUP_LABEL[group]}</div>
            {list.map((i) => {
              const verdict = verdicts.get(i.id);
              const marks = [i.id === currentId && 'now', verdict && 'done', verdict?.ok === false && 'rejected', !verdict && group === 'changed' && 'target'];
              return (
                <button
                  key={i.id}
                  ref={i.id === currentId ? now : undefined}
                  className={`stub ${marks.filter(Boolean).join(' ')}`}
                  aria-current={i.id === currentId || undefined}
                  aria-label={`${numberOf(i.id)} ${i.summary.note || '메모 없음'}, ${verdict ? (verdict.ok ? '승인함' : '반려함') : GROUP_LABEL[group]}`}
                  onClick={() => select(i.id)}
                  onPointerEnter={show(i)}
                  onPointerLeave={hide}
                  onFocus={show(i)}
                  onBlur={hide}
                >
                  {verdict && <Icon name={verdict.ok ? 'check' : 'back'} size={11} />}
                  {padId(i.id)}
                </button>
              );
            })}
          </div>
        );
      })}
      {tip && (
        <div className="tip" style={{ top: tip.top }} aria-hidden="true">
          <strong>{tip.item.summary.note || '메모 없음'}</strong>
          <span className="mono">{tip.item.summary.page}</span>
        </div>
      )}
    </nav>
  );
}

/** 절취선 아래: 내가 남긴 메모, 에이전트의 처리 기록, 판정 */
function Judge(props: {
  review: Review;
  item: ReviewItem;
  rejecting: boolean;
  setRejecting: (on: boolean) => void;
  recordOpen: boolean;
  setRecordOpen: (on: boolean) => void;
}) {
  const { review, item, rejecting, recordOpen } = props;
  const { summary, group } = item;
  const verdict = review.verdicts.get(item.id);
  return (
    <div className="judge">
      <span className="no">{numberOf(item.id)}</span>
      <div className="about">
        <p className={`note ${summary.note ? '' : 'empty'}`} title={summary.note}>
          {summary.note || '메모 없이 담은 항목입니다'}
        </p>
        <div className="meta">
          <span className="category" title={summary.category}>{summary.category}</span>
          <span className="path mono" title={summary.page}>{summary.page}</span>
          {item.place && <span className="place mono" title="수정 위치">{item.place}</span>}
          {group === 'same' && <span>고쳤다는 기록과 달리 담은 자리가 그대로입니다</span>}
          {group === 'check' && item.after && <span title={item.reason}>{item.reason}</span>}
        </div>
        {item.latest.length ? (
          <button className="record-line" aria-expanded={recordOpen} aria-controls="record" title={recordOpen ? '처리 기록 접기' : '처리 기록 모두 보기'} onClick={() => props.setRecordOpen(!recordOpen)}>
            <Icon name="chevron" size={14} className="chev" />
            <span className="record-name">처리 기록</span>
            {!recordOpen && <span className="record-brief">{item.latest.map((line) => line.replace(/^- /, '').replaceAll('`', '')).join('  ')}</span>}
          </button>
        ) : (
          <p className="record-line none-yet">에이전트가 남긴 처리 기록이 없습니다</p>
        )}
      </div>
      {verdict ? (
        <span className="stamp filled">{verdict.ok ? '승인함' : `반려함: ${verdict.type}`}</span>
      ) : (
        <>
          {group !== 'changed' && <span className="stamp">{group === 'same' ? '변화 없음' : '직접 확인 필요'}</span>}
          <div className="acts">
            {rejecting ? (
              <>
                <button className="btn big" onClick={() => props.setRejecting(false)}>
                  취소 <kbd>Esc</kbd>
                </button>
                <button className="btn big primary" type="submit" form="reject" disabled={review.busy}>
                  반려하기 <kbd>Enter</kbd>
                </button>
              </>
            ) : (
              <>
                <button className="btn big" disabled={review.busy} onClick={() => props.setRejecting(true)}>
                  반려 <kbd>R</kbd>
                </button>
                <button className="btn big primary" disabled={review.busy} onClick={review.approve}>
                  승인 <kbd>Enter</kbd>
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function RejectForm({ initial, onSubmit }: { initial: RejectType | null; onSubmit: (type: RejectType, note: string) => void }) {
  const [type, setType] = useState(initial);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const noteField = useRef<HTMLInputElement>(null);
  const pick = useCallback((next: RejectType) => {
    setType(next);
    setError('');
    if (needsNote(next)) noteField.current?.focus();
    else form.current?.querySelector<HTMLInputElement>(`[value="${next}"]`)?.focus();
  }, []);
  useEffect(() => {
    (initial ? form.current?.querySelector<HTMLInputElement>(':checked') : form.current)?.focus();
  }, [initial]);
  // 숫자 키로 유형을 고른다. 한글 입력 상태에서도 되도록 키 자리로 본다
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const digit = e.code.match(/^(?:Digit|Numpad)([1-9])$/)?.[1];
      const next = digit && REJECT_TYPES[Number(digit) - 1];
      if (!next || e.target === noteField.current || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      pick(next);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [pick]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!type) {
      setError('반려 유형을 하나 고르세요.');
      form.current?.focus();
    } else if (needsNote(type) && !note.trim()) {
      setError('기타로 반려할 때는 무엇이 문제인지 적어야 합니다.');
      noteField.current?.focus();
    } else onSubmit(type, note);
  };
  return (
    <form id="reject" className="fold reject" ref={form} tabIndex={-1} aria-label="반려 이유" onSubmit={submit}>
      <fieldset className="kinds" aria-label="반려 유형">
        {REJECT_TYPES.map((name, i) => (
          <label className="kind" key={name}>
            <input type="radio" name="type" value={name} checked={type === name} onChange={() => pick(name)} />
            <kbd>{i + 1}</kbd>
            {name}
          </label>
        ))}
      </fieldset>
      <input
        ref={noteField}
        className="reject-note"
        aria-label="반려 메모"
        aria-invalid={!!error && !!type}
        aria-describedby={error ? 'reject-error' : undefined}
        autoComplete="off"
        placeholder={type && needsNote(type) ? '무엇이 문제인지 적으세요(필수)' : '덧붙일 말(선택)'}
        value={note}
        onChange={(e) => {
          setNote(e.target.value);
          setError('');
        }}
      />
      {error && (
        <p className="reject-error" id="reject-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

/** 처리 기록 전문. 백틱으로 감싼 부분만 코드 글꼴로 보인다 */
function RecordText({ lines }: { lines: string[] }) {
  return (
    <div className="record">
      {lines.map((line, i) => (
        <p key={i} className={line.startsWith('#') ? 'record-head' : ''}>
          {line.replace(/^(#+|-) /, '').split('`').map((part, j) => (j % 2 ? <code key={j}>{part}</code> : part))}
        </p>
      ))}
    </div>
  );
}

function Finished({ review: { items, verdicts, select } }: { review: Review }) {
  const rejected = items.filter((i) => verdicts.get(i.id)?.ok === false);
  const approved = verdicts.size - rejected.length;
  return (
    <div className="finished">
      <h1>{verdicts.size}건을 모두 판정했습니다</h1>
      <p>
        {approved > 0 && `승인한 ${approved}건은 보관함으로 옮겼습니다. `}
        {rejected.length > 0 && `반려한 ${rejected.length}건은 이유와 함께 대기로 돌렸습니다. 사이드 패널에서 다시 넘기세요.`}
      </p>
      {rejected.length > 0 && (
        <ul>
          {rejected.map((i) => {
            const verdict = verdicts.get(i.id)!;
            return (
              <li key={i.id}>
                <button onClick={() => select(i.id)}>
                  <span className="no">{numberOf(i.id)}</span>
                  <span className="finished-note">{i.summary.note || '메모 없음'}</span>
                  <span className="finished-why">{verdict.note ? `${verdict.type}: ${verdict.note}` : verdict.type}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Blocked({ review: { state, message, unlock }, origin }: { review: Review; origin: string }) {
  if (state === 'loading') return <main className="blank" aria-busy="true" />;
  return (
    <main className="blank">
      {state === 'locked' ? (
        <>
          <h1>프로젝트 폴더를 다시 열어 주세요</h1>
          <p>Chrome 이 폴더 사용 허락을 다시 묻습니다. 허락하면 검수할 항목을 불러옵니다.</p>
          <button className="btn primary big" onClick={unlock}>
            폴더 사용 허락
          </button>
        </>
      ) : state === 'no-folder' ? (
        <>
          <h1>연결된 프로젝트 폴더가 없습니다</h1>
          <p>
            <span className="mono">{origin}</span> 탭에서 사이드 패널을 열고 프로젝트 폴더를 연결하세요.
          </p>
        </>
      ) : (
        <>
          <h1>검수할 항목을 읽지 못했습니다</h1>
          <p>{message.text}</p>
          <button className="btn primary big" onClick={() => location.reload()}>
            다시 읽기
          </button>
        </>
      )}
    </main>
  );
}

interface Keys {
  rejecting: boolean;
  peekable: boolean;
  canJudge: boolean;
  onPeek: (on: boolean) => void;
  onMove: (step: 1 | -1) => void;
  onApprove: () => void;
  onReject: () => void;
  onCancel: () => void;
  onUndo: () => void;
}

/** 화면 전체의 단축키. 버튼이나 입력칸에 초점이 있으면 Enter 와 Space 는 그 자리의 것이다 */
function useKeys(keys: Keys) {
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => {
    const on = (e: KeyboardEvent, selector: string) => (e.target as Element | null)?.closest?.(selector);
    const onDown = (e: KeyboardEvent) => {
      const k = latest.current;
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      if (e.code === 'Space') {
        if (on(e, 'input, button:not([data-peek])')) return;
        e.preventDefault();
        if (!e.repeat && k.peekable) k.onPeek(true);
        return;
      }
      if (k.rejecting) {
        if (e.key === 'Escape') k.onCancel();
        // 유형 단추에서도 Enter 로 보낸다(입력칸에서는 브라우저가 보낸다)
        else if (e.key === 'Enter' && !e.repeat && !on(e, 'button, .reject-note')) {
          e.preventDefault();
          document.querySelector<HTMLFormElement>('#reject')?.requestSubmit();
        }
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (on(e, '.material')) return;
        e.preventDefault();
        k.onMove(e.key === 'ArrowDown' ? 1 : -1);
      } else if (e.repeat) {
        // 길게 눌러 여러 건이 잇달아 승인되지 않게 한다
        if (e.key === 'Enter') e.preventDefault();
      } else if (e.code === 'KeyZ') k.onUndo();
      else if (!k.canJudge) return;
      else if (e.key === 'Enter' && !on(e, 'button')) {
        e.preventDefault();
        k.onApprove();
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        k.onReject();
      }
    };
    const onUp = (e: KeyboardEvent) => e.code === 'Space' && latest.current.onPeek(false);
    // 마우스로 누른 버튼에 초점을 남기지 않는다. 이어서 누른 Enter 가 판정으로 가야 한다
    const onMouse = (e: MouseEvent) => (e.target as Element).closest('button') && e.preventDefault();
    document.addEventListener('keydown', onDown);
    document.addEventListener('keyup', onUp);
    document.addEventListener('mousedown', onMouse);
    return () => {
      document.removeEventListener('keydown', onDown);
      document.removeEventListener('keyup', onUp);
      document.removeEventListener('mousedown', onMouse);
    };
  }, []);
}

import { useLayoutEffect, useRef, useState } from 'react';
import { PhrasePart, phraseDiff } from '@/lib/phrase';
import { ReviewItem } from './useReview';

/** 그림 둘레에 두는 빈 자리 */
const MARGIN = 24;
/** 작은 요소도 실제 크기의 두 배까지만 키운다 */
const MAX_ZOOM = 2;
/** 위아래로 놓을 때 이만큼 더 커지면 좌우 대신 위아래로 놓는다 */
const STACK_GAIN = 1.25;

interface Size {
  width: number;
  height: number;
}

/** 두 그림이 같은 배율로 들어가는 크기와, 좌우·위아래 중 크게 보이는 배치 */
function fit(stage: Size, cap: number, shots: Size[], sideOnly: boolean) {
  const width = Math.max(...shots.map((s) => s.width));
  const height = Math.max(...shots.map((s) => s.height));
  const zoom = (w: number, h: number) => Math.max(0.05, Math.min((w - MARGIN * 2) / width, (h - MARGIN * 2) / height, MAX_ZOOM / devicePixelRatio));
  const side = zoom(stage.width / 2, stage.height - cap);
  const stacked = shots.length > 1 ? zoom(stage.width, stage.height / 2 - cap) : 0;
  const wide = stacked > side * STACK_GAIN;
  const stack = wide && !sideOnly;
  return { wide, stack, scale: stack ? stacked : side, width, height };
}

function Phrase({ part }: { part: PhrasePart }) {
  return (
    <span className="phrase">
      {part.head}
      {part.mid && (part.mid.trim() ? <mark>{part.mid}</mark> : <mark className="gap">{part.mid}</mark>)}
      {part.tail}
    </span>
  );
}

/** 수정 전후 화면. 겹쳐 보는 동안에는 수정 후 자리에 수정 전 화면이 나온다 */
export function Compare({ item, peeking, onPeek }: { item: ReviewItem; peeking: boolean; onPeek: (on: boolean) => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [natural, setNatural] = useState<Record<string, Size>>({});
  const [sideOnly, setSideOnly] = useState(false);
  useLayoutEffect(() => {
    const el = stage.current!;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const { before, after, phrase } = item;
  const shots = [before, after].filter((url) => url !== undefined);
  const sizes = shots.map((url) => natural[url]).filter(Boolean);
  const layout = sizes.length === shots.length && sizes.length > 0 && size.width > 0 ? fit(size, phrase ? 56 : 36, sizes, sideOnly) : null;
  const both = before !== undefined && after !== undefined;
  const [was, now] = phrase ? phraseDiff(phrase.before, phrase.after ?? phrase.before) : [];
  const resized = both && item.beforeWidth !== undefined && item.afterWidth !== undefined && item.beforeWidth !== item.afterWidth;

  const picture = (url: string, alt: string) => (
    <div className="plate" style={layout ? { width: layout.width * layout.scale, height: layout.height * layout.scale } : { visibility: 'hidden' }}>
      <img
        src={url}
        alt={alt}
        draggable={false}
        style={layout && natural[url] ? { width: natural[url].width * layout.scale } : undefined}
        onLoad={({ currentTarget: { naturalWidth: width, naturalHeight: height } }) => setNatural((n) => ({ ...n, [url]: { width, height } }))}
      />
    </div>
  );

  return (
    <div ref={stage} className={`stage ${layout?.stack ? 'stack' : ''} ${phrase ? 'worded' : ''} ${peeking ? 'peeking' : ''}`}>
      <header className="cap a">
        <span className="cap-name">수정 전</span>
        {was ? <Phrase part={was} /> : before && item.beforeWidth !== undefined && <span className="cap-fact">화면 폭 {resized ? <b>{item.beforeWidth}</b> : item.beforeWidth}</span>}
        {layout?.wide && (
          <div className="cap-tools">
            <button className="btn flat" onClick={() => setSideOnly(!sideOnly)}>
              {sideOnly ? '위아래로 놓기' : '좌우로 놓기'}
            </button>
          </div>
        )}
      </header>
      <header className="cap b">
        <span className="cap-name">{peeking ? '수정 전' : '수정 후'}</span>
        {phrase ? (
          phrase.after !== undefined ? <Phrase part={now!} /> : <span className="cap-fact">담은 글자를 찾지 못했습니다</span>
        ) : (
          after && item.afterWidth !== undefined && <span className="cap-fact">화면 폭 {resized ? <b>{item.afterWidth}</b> : item.afterWidth}</span>
        )}
        {phrase && resized && <span className="cap-fact">화면 폭 <b>{item.beforeWidth} → {item.afterWidth}</b></span>}
        {after && item.at && <span className="cap-fact mono" title="고친 코드를 띄운 서버에서 찍었습니다">{item.at.replace(/^https?:\/\//, '')}</span>}
        <div className="cap-tools">
          {both && (
            <button
              className={`btn flat ${peeking ? 'on' : ''}`}
              data-peek
              title="누르고 있는 동안 이 자리에 수정 전 화면이 보입니다"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                onPeek(true);
              }}
              onPointerUp={() => onPeek(false)}
              onPointerCancel={() => onPeek(false)}
            >
              수정 전 겹쳐 보기 <kbd>Space</kbd>
            </button>
          )}
          {after && item.url && <OpenPage url={item.url} className="flat" />}
        </div>
      </header>
      <div className={`frame a ${before ? '' : 'plain'}`}>{before ? picture(before, '수정 전 화면') : <Material text={item.material} />}</div>
      <div className={`frame b ${after ? '' : 'plain'}`}>
        {after ? (
          <>
            <div className="under">{picture(after, '수정 후 화면')}</div>
            {before && <div className="over">{picture(before, '겹쳐 보는 수정 전 화면')}</div>}
          </>
        ) : (
          <div className="none">
            <h2>비교할 화면이 없습니다</h2>
            <p>{item.reason} 실제 화면에서 고쳐졌는지 확인한 뒤 판정하세요.</p>
            {item.url && <OpenPage url={item.url} className="big" />}
          </div>
        )}
      </div>
    </div>
  );
}

/** 항목의 페이지를 새 탭으로 연다 */
function OpenPage({ url, className }: { url: string; className: string }) {
  return (
    <button className={`btn ${className}`} onClick={() => window.open(url, '_blank', 'noopener')}>
      실제 화면 열기
    </button>
  );
}

/** 담은 자료(md 본문). 제목과 그림 줄은 화면에 이미 있으므로 뺀다 */
function Material({ text }: { text: string }) {
  const body = text.split(/\r?\n/).filter((line) => !/^# |^- (메모|스크린샷):/.test(line)).join('\n').trim();
  return <pre className="material" tabIndex={0}>{body}</pre>;
}

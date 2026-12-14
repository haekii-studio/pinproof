import { collapse, findOnly, locateQuote } from '@/lib/dom';
import { RecaptureResult, RecaptureTarget } from '@/lib/messages';

/** 대상이 나타날 때까지, 그리고 화면이 멈출 때까지 기다리는 한도 */
const WAIT_MS = 8000;
/** 위치와 글자가 이만큼 그대로면 다 그려진 것으로 본다 */
const STILL_MS = 500;
/** 대상이 없는 채로 이만큼 아무 변화가 없으면 더 기다리지 않는다 */
const ABSENT_MS = 2000;
const STEP_MS = 100;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Tools {
  shoot: (rect: Box) => Promise<{ dataUrl?: string; error?: string; inner?: Box }>;
  pendingRequests: () => Promise<number>;
}

interface Found {
  box: Box;
  el: Element | null;
  text?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const boxOf = (r: DOMRect): Box => ({ left: r.left, top: r.top, width: r.width, height: r.height });

/** 담은 화면이 열려 있는지. ?tab= 처럼 쿼리로 바뀌는 화면이 있어 쿼리까지 본다. 해시는 경로로 쓸 때만 본다 */
function onPage(url: string): boolean {
  const want = new URL(url);
  if (location.pathname !== want.pathname || location.search !== want.search) return false;
  return !want.hash.startsWith('#/') || location.hash.split('?')[0] === want.hash.split('?')[0];
}

const regionScroll = (t: RecaptureTarget) => {
  const { rect, anchor } = t.region!;
  return { x: anchor.x - Math.round(rect.width / 2) - rect.x, y: anchor.y - rect.y };
};

/** 위치(구조 경로)로 찾은 요소의 글자가 담을 때와 한 낱말도 겹치지 않는지 */
function unlike(t: RecaptureTarget, el: Element): boolean {
  if (!t.text || !t.selector?.includes(' > ')) return false;
  const words = (text: string) => collapse(text).split(' ').filter(Boolean);
  const now = new Set(words(el.textContent ?? ''));
  return now.size > 0 && !words(t.text).some((word) => now.has(word));
}

/** 담을 때와 같은 위치가 되게 스크롤하고 대상의 자리를 돌려준다. 아직 없으면 null */
function place(t: RecaptureTarget): Found | null {
  if (t.region) {
    const to = regionScroll(t);
    window.scrollTo({ left: to.x, top: to.y, behavior: 'instant' });
    const { x, y, width, height } = t.region.rect;
    const { children } = t.region;
    const inside = children.filter((selector) => {
      const r = findOnly(document, selector)?.getBoundingClientRect();
      return !!r && r.width > 0 && r.right > x && r.left < x + width && r.bottom > y && r.top < y + height;
    });
    // 안에 있던 요소의 절반은 그 자리에 있어야 같은 영역으로 본다
    return inside.length > 0 && inside.length * 2 >= children.length ? { box: { left: x, top: y, width, height }, el: null } : null;
  }
  const el = t.selector ? findOnly(document, t.selector) : null;
  if (!el) return null;
  const range = t.quote ? locateQuote(el, t.quote) : null;
  const rect = () => (range ?? el).getBoundingClientRect();
  if (rect().width === 0 || rect().height === 0) return null;
  const inner = range?.startContainer.parentElement ?? el;
  if (t.viewTop === undefined) {
    inner.scrollIntoView({ block: rect().height > innerHeight ? 'start' : 'center', inline: 'nearest', behavior: 'instant' });
  } else {
    inner.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    window.scrollBy({ top: rect().top - t.viewTop, behavior: 'instant' });
  }
  return { box: boxOf(rect()), el, text: range ? collapse(range.toString()) : undefined };
}

/** 끝이 있는 애니메이션이 도는 중인지(계속 도는 것은 기다려도 멈추지 않는다) */
function animating(): boolean {
  return document.getAnimations().some((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity);
}

/** 검수: 담았던 자리를 지금 화면에서 다시 찾아 찍는다 */
export async function recapture(t: RecaptureTarget, tools: Tools): Promise<RecaptureResult> {
  await document.fonts.ready;
  let found: Found | null = null;
  let seen = '';
  let still = 0;
  let waitUntil = Date.now() + WAIT_MS;
  let appeared = false;
  while (Date.now() < waitUntil) {
    const next = place(t);
    // 대상이 처음 나타나면, 나머지가 다 그려질 시간을 새로 준다
    if (next && !appeared) {
      appeared = true;
      waitUntil = Date.now() + WAIT_MS;
    }
    found = next;
    const look = JSON.stringify([next?.box, (next?.el ?? document.body).textContent]);
    const calm = look === seen && !animating() && (await tools.pendingRequests()) === 0;
    seen = look;
    still = calm ? still + STEP_MS : 0;
    if (still >= (next ? STILL_MS : ABSENT_MS)) break;
    await sleep(STEP_MS);
  }
  const settled = still >= STILL_MS;
  if (!onPage(t.url)) return { ok: false, reason: 'moved' };
  if (!found) return { ok: false, reason: t.region ? 'place' : 'missing' };
  if (t.region) {
    const to = regionScroll(t);
    if (Math.abs(scrollX - to.x) > 1 || Math.abs(scrollY - to.y) > 1) return { ok: false, reason: 'place' };
  }
  if (found.el && t.tag && found.el.tagName.toLowerCase() !== t.tag) return { ok: false, reason: 'missing' };
  const shot = await tools.shoot(found.box);
  if (!shot.dataUrl) return shot.error ? { ok: false, reason: 'capture', detail: shot.error } : { ok: false, reason: 'place' };
  return {
    ok: true,
    dataUrl: shot.dataUrl,
    inner: shot.inner!,
    viewportWidth: innerWidth,
    text: found.text,
    aligned: !!t.region || (t.viewTop !== undefined && Math.abs(found.box.top - t.viewTop) <= 1),
    settled,
    doubtful: !!found.el && !found.text && unlike(t, found.el),
  };
}

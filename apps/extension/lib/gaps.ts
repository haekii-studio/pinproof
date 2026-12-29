import type { ElementGap, GapSide } from '@pinproof/shared';
import { friendlyName } from './dom';

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** 화면에 그릴 때 쓰는 간격. 선은 대상의 변에서 상대까지, cross 는 선이 지나는 반대 축의 자리 */
export interface MeasuredGap extends ElementGap {
  from: number;
  until: number;
  cross: number;
}

const SIDES: GapSide[] = ['top', 'right', 'bottom', 'left'];
/** 줄이 수천 개인 표에서도 마우스를 따라오게, 가까운 형제만 본다 */
const NEAR = 100;

const middle = (a0: number, a1: number, b0: number, b1: number) =>
  (Math.max(a0, b0) + Math.min(a1, b1)) / 2;

/**
 * 변마다 가장 가까운 상대까지의 거리. 그 방향으로 나란히 겹치는 이웃이 있으면 이웃, 없으면 부모 테두리 안쪽까지 잰다.
 * 상대와 겹치거나 부모 밖으로 나가 있으면 그 변은 없다
 */
export function gapsBetween(
  el: Rect,
  parent: Rect,
  others: { rect: Rect; to: () => string }[],
): MeasuredGap[] {
  const found: MeasuredGap[] = [];
  for (const side of SIDES) {
    const upright = side === 'top' || side === 'bottom';
    const [lo, hi, c0, c1] = upright
      ? (['top', 'bottom', 'left', 'right'] as const)
      : (['left', 'right', 'top', 'bottom'] as const);
    const ahead = side === 'right' || side === 'bottom';
    const from = ahead ? el[hi] : el[lo];
    const distance = (until: number) => (ahead ? until - from : from - until);
    let best: {
      d: number;
      until: number;
      to: () => string;
      rect: Rect;
    } | null = null;
    for (const { rect, to } of others) {
      if (Math.min(el[c1], rect[c1]) - Math.max(el[c0], rect[c0]) <= 0.5)
        continue;
      const until = ahead ? rect[lo] : rect[hi];
      const d = distance(until);
      if (d > -0.5 && (!best || d < best.d)) best = { d, until, to, rect };
    }
    best ??= {
      d: distance(parent[side]),
      until: parent[side],
      to: () => '부모',
      rect: parent,
    };
    if (best.d <= -0.5) continue;
    const px = Math.max(0, Math.round(best.d * 10) / 10);
    found.push({
      side,
      px,
      to: best.to(),
      from,
      until: best.until,
      cross: middle(el[c0], el[c1], best.rect[c0], best.rect[c1]),
    });
  }
  return found;
}

const hasBox = (r: Rect) => r.right - r.left > 0 && r.bottom - r.top > 0;

/** 부모 안의 이웃. 글자만 있는 이웃(아이콘 옆 글자)도 센다 */
function neighbors(
  el: Element,
  parent: Element,
): { rect: Rect; to: () => string }[] {
  const out: { rect: Rect; to: () => string }[] = [];
  const visit = (box: Element) => {
    const all = Array.from(box.childNodes);
    const at = all.findIndex((n) => n.contains(el));
    for (const node of all.slice(
      Math.max(0, at - NEAR),
      Math.max(0, at) + NEAR + 1,
    )) {
      if (node === el) continue;
      if (node instanceof Element) {
        const rect = node.getBoundingClientRect();
        // display: contents 는 상자가 없으므로 그 안의 요소가 이웃이다
        if (!hasBox(rect) && getComputedStyle(node).display === 'contents')
          visit(node);
        else if (
          hasBox(rect) &&
          !node.contains(el) &&
          getComputedStyle(node).visibility !== 'hidden'
        )
          out.push({ rect, to: () => `<${friendlyName(node)}>` });
      } else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
        const range = document.createRange();
        range.selectNodeContents(node);
        const rect = range.getBoundingClientRect();
        if (hasBox(rect)) out.push({ rect, to: () => '글자' });
      }
    }
  };
  visit(parent);
  return out;
}

export function measureGaps(
  el: Element,
  parent: Element | null,
): MeasuredGap[] {
  if (!parent) return [];
  const r = parent.getBoundingClientRect();
  const css = getComputedStyle(parent);
  const edge = (side: GapSide) =>
    parseFloat(css.getPropertyValue(`border-${side}-width`)) || 0;
  const inner = {
    left: r.left + edge('left'),
    top: r.top + edge('top'),
    right: r.right - edge('right'),
    bottom: r.bottom - edge('bottom'),
  };
  return gapsBetween(el.getBoundingClientRect(), inner, neighbors(el, parent));
}

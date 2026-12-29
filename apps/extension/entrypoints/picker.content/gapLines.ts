import type { MeasuredGap } from '@/lib/gaps';

/** 고르는 동안 대상에서 이웃 · 부모까지 긋는 선과 px. 숫자가 선보다 크면 선 옆에 비껴 적는다 */
export class GapLines {
  private wrap = document.createElement('div');

  constructor(root: ShadowRoot, before: Element) {
    this.wrap.className = 'gaps';
    this.wrap.setAttribute('aria-hidden', 'true');
    root.insertBefore(this.wrap, before);
  }

  show(gaps: MeasuredGap[]) {
    this.wrap.replaceChildren(
      ...gaps
        .filter((g) => g.px >= 1)
        .map((g) => {
          const upright = g.side === 'top' || g.side === 'bottom';
          const start = Math.min(g.from, g.until);
          const line = document.createElement('div');
          line.className = `gap ${upright ? 'v' : 'h'}`;
          line.dataset.side = g.side;
          Object.assign(
            line.style,
            upright
              ? { left: `${g.cross}px`, top: `${start}px`, height: `${g.px}px` }
              : { top: `${g.cross}px`, left: `${start}px`, width: `${g.px}px` },
          );
          const num = document.createElement('span');
          num.textContent = String(Math.round(g.px));
          line.append(num);
          return line;
        }),
    );
  }

  hide() {
    this.wrap.replaceChildren();
  }
}

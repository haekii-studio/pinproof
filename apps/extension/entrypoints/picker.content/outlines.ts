import { badgeSpots } from '@/lib/badges';

/** 함께 고른 요소들의 테두리와 번호. 스크롤해도 요소를 따라간다 */
export class Outlines {
  private wrap = document.createElement('div');
  private items: { el: Element; box: HTMLElement; num: HTMLElement }[] = [];

  constructor(root: ShadowRoot) {
    this.wrap.className = 'picks';
    root.append(this.wrap);
  }

  show(els: Element[]) {
    this.items = els.map((el, i) => {
      const box = document.createElement('div');
      box.className = 'sel';
      const num = document.createElement('span');
      num.className = 'pick-num';
      num.textContent = String(i + 1);
      return { el, box, num };
    });
    this.wrap.replaceChildren(...this.items.flatMap((it) => [it.box, it.num]));
    this.tick();
  }

  tick() {
    if (!this.items.length) return;
    const rects = this.items.map((it) => it.el.getBoundingClientRect());
    const spots = badgeSpots(rects);
    this.items.forEach(({ el, box, num }, i) => {
      const r = rects[i];
      box.hidden = num.hidden = !el.isConnected;
      Object.assign(box.style, {
        left: `${r.left - 2}px`,
        top: `${r.top - 2}px`,
        width: `${r.width + 4}px`,
        height: `${r.height + 4}px`,
      });
      Object.assign(num.style, {
        left: `${spots[i].x}px`,
        top: `${spots[i].y}px`,
      });
      // 위로 스크롤해 화면을 벗어난 요소의 번호가 위 모서리에 남지 않게
      if (r.bottom <= 0 || r.right <= 0) num.hidden = true;
    });
  }
}

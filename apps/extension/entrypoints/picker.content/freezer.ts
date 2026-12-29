/**
 * 페이지의 CSS 애니메이션 · transition · Web Animations 와 영상을 멈춘다.
 * 애니메이션은 pause() 대신 재생 속도를 0 으로 둔다. pause() 를 한 번 부르면 그 뒤로 페이지의 animation-play-state 가 듣지 않는다.
 * 멈춘 동안 새로 시작한 것도 멈춘다. 마우스가 떠나며 닫히기 시작한 메뉴도 열린 채로 남는다.
 */
export class Freezer {
  private rates: Map<Animation, number> | null = null;
  private videos = new Set<HTMLVideoElement>();
  private roots: (Document | ShadowRoot)[] = [];

  /** own 은 PINProof 오버레이. 이 안의 모션은 멈추지 않는다 */
  constructor(private own: ShadowRoot) {}

  get on() {
    return this.rates !== null;
  }

  freeze() {
    if (this.on) return;
    this.rates = new Map();
    this.roots = [document];
    for (const el of document.querySelectorAll('*')) this.addRoot(el);
    this.hold();
  }

  /** 멈춘 동안 매 프레임 부른다 */
  hold() {
    if (!this.rates) return;
    for (const root of this.roots) {
      for (const a of root.getAnimations()) {
        if (
          a.playState !== 'running' ||
          a.playbackRate === 0 ||
          this.rates.has(a)
        )
          continue;
        // 스크롤에 묶인 애니메이션은 시간이 아니라 사용자가 움직인다
        if (a.timeline !== document.timeline) continue;
        if (
          (a.effect as KeyframeEffect | null)?.target?.getRootNode() ===
          this.own
        )
          continue;
        this.rates.set(a, a.playbackRate);
        a.playbackRate = 0;
      }
      for (const v of root.querySelectorAll('video')) {
        if (v.paused || v.ended) continue;
        this.videos.add(v);
        v.pause();
      }
    }
  }

  /** 멈춘 것만 멈춘 자리에서 다시 재생한다 */
  release() {
    if (!this.rates) return;
    for (const [a, rate] of this.rates)
      if (a.playbackRate === 0) a.playbackRate = rate;
    for (const v of this.videos) if (v.isConnected) v.play().catch(() => {});
    this.rates = null;
    this.videos.clear();
    this.roots = [];
  }

  private addRoot(el: Element) {
    const root = el.shadowRoot;
    if (!root || root === this.own) return;
    this.roots.push(root);
    for (const inner of root.querySelectorAll('*')) this.addRoot(inner);
  }
}

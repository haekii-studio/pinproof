import {
  FILM_LENGTH,
  SCENES,
  clamp,
  mix,
  nearestStill,
  sceneProgress,
} from '../model/scenes';

type Ease = (k: number) => number;
type Point = [number, number];

const linear: Ease = (k) => k;
const inOut: Ease = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
const outQuart: Ease = (k) => 1 - (1 - k) ** 4;
const outBack: Ease = (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;

/** 결함의 원인인 여백. 고쳐지면 GAP_FIXED 로 줄어든다 */
const GAP_BROKEN = 44;
const GAP_FIXED = 12;

/** 첫 화면에서 핀 하나가 떨어지는 시간표(ms) */
const PIN_DELAY = 250;
const PIN_STAGGER = 230;
const PIN_FALL = 520;
const INTRO_END = 1400;

/**
 * 스크롤 위치에 맞춰 필름을 그린다. 프레임마다 여러 요소의 transform 을 함께 바꾸므로
 * React 상태를 거치지 않고 DOM 에 바로 쓴다. 돌려주는 함수로 정리한다.
 */
export function mountFilm(film: HTMLElement): () => void {
  const el = <T extends Element = HTMLElement>(name: string) =>
    film.querySelector<T>(`[data-el="${name}"]`)!;
  const all = (selector: string) => [
    ...film.querySelectorAll<HTMLElement>(selector),
  ];

  const stage = el('stage');
  const night = el('night');
  const view = el('view');
  const scene = el('scene');
  const world = el('world');
  const win = el('win');
  const stamp = el('stamp');
  const compare = el('compare');
  const string = el<SVGElement>('string');
  const loop = el<SVGElement>('loop');
  const issue = el('issue');
  const diffOld = el('diffOld');
  const diffNew = el('diffNew');
  const box = [el('boxback'), el('boxfront')];
  const rail = el('rail');
  const railButtons = all('.rail button');
  const pins = all('.pin');
  const tickets = all('.tk');
  const approvals = all('.tk em');
  const flaws = [0, 1, 2].map((i) =>
    film.querySelector<HTMLElement>(`[data-flaw="${i}"]`)!,
  );
  const captions = all('.cap').map((node) => ({
    node,
    from: Number(node.dataset.in),
    to: Number(node.dataset.out),
  }));

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let t = 0;
  let scale = 1;
  let focus: Point[] = [];
  let dropped = [0, 0, 0];
  let introDone = reduced.matches;
  let introStart: number | null = null;
  let pointer = { x: 0, y: 0 };
  let frame = 0;

  const seg = (from: number, to: number, ease: Ease = inOut) =>
    ease(clamp((t - from) / (to - from)));

  const place = (
    node: HTMLElement,
    x: number,
    y: number,
    s = 1,
    rotate = 0,
    opacity = 1,
  ) => {
    node.style.transform = `translate(${x}px,${y}px) rotate(${rotate}deg) scale(${s})`;
    node.style.opacity = String(opacity);
    node.style.visibility = opacity < 0.01 ? 'hidden' : 'visible';
  };

  /** 결함 요소에 핀이 꽂힐 자리(장면 좌표). 화면의 기울기와 배치 변화를 그대로 따라간다 */
  const pinSpot = (i: number, base: DOMRect): Point => {
    const r = flaws[i].getBoundingClientRect();
    const w = win.getBoundingClientRect();
    const x = [
      r.right - r.width * 0.12,
      Math.min(r.left + r.width * 0.4, w.right - r.width * 0.12),
      r.left + r.width * 0.55,
    ][i];
    return [
      (x - base.left) / scale,
      (r.top + r.height * 0.3 - base.top) / scale,
    ];
  };

  const measure = () => {
    scale = Math.min(view.clientWidth / 660, view.clientHeight / 640, 1.45);
    scene.style.transform = `scale(${scale})`;
    world.style.transform = 'none';
    win.style.setProperty('--g', `${GAP_BROKEN}px`);
    const base = scene.getBoundingClientRect();
    focus = [0, 1, 2].map((i) => pinSpot(i, base));
  };

  const draw = () => {
    // 카메라: 바로 서면서 결함 세 곳을 차례로 가까이 본다
    const flat = seg(0.05, 0.45);
    const tilt = 1 - flat;
    const zoomIn = seg(0.18, 0.52);
    const toSecond = seg(0.86, 1.08);
    const toThird = seg(1.28, 1.5);
    const zoomOut = seg(1.7, 1.95);
    const close = zoomIn * (1 - zoomOut);
    const [fx, fy] = [0, 1].map((axis) => {
      const first = mix(320, focus[0][axis], zoomIn);
      const second = mix(first, focus[1][axis], toSecond);
      return mix(mix(second, focus[2][axis], toThird), 320, zoomOut);
    });

    const leave = seg(1.85, 2.1);
    const back = seg(3.28, 3.52);
    const fixed = seg(3.62, 3.95);
    const filed = seg(4.34, 4.62);
    const zoom = mix(1.02, 1, flat) * (1 + 0.5 * close);
    const worldScale =
      zoom * (1 - 0.3 * leave * (1 - back)) * mix(1, 0.16, filed);
    const slam =
      t > 4.02 && t < 4.14
        ? Math.sin((t - 4.02) * 150) * 5 * (1 - (t - 4.02) / 0.12)
        : 0;
    const x = (320 - fx) * zoom + slam + tilt * (-22 + pointer.x * 10);
    const y =
      (320 - fy) * zoom -
      105 * close +
      190 * filed +
      tilt * (18 + pointer.y * 8);
    world.style.transform =
      `perspective(1500px) translate(${x}px,${y}px) rotateX(${tilt * (34 - pointer.y * 5)}deg) ` +
      `rotateY(${tilt * pointer.x * 7}deg) rotateZ(${tilt * -15}deg) scale(${worldScale})`;
    const worldOpacity = (1 - leave * (1 - back)) * (1 - seg(4.54, 4.64));
    world.style.opacity = String(worldOpacity);
    world.style.visibility = worldOpacity < 0.01 ? 'hidden' : 'visible';
    win.style.setProperty('--g', `${mix(GAP_BROKEN, GAP_FIXED, fixed)}px`);

    // 결함 테두리와 핀
    const picked = [
      seg(0.46, 0.58, outQuart),
      seg(1.02, 1.12, outQuart),
      seg(1.44, 1.54, outQuart),
    ];
    flaws.forEach((flaw, i) =>
      flaw.style.setProperty('--o', String(picked[i] * (1 - seg(1.72, 1.85)))),
    );
    const base = scene.getBoundingClientRect();
    const spots = flaws.map((_, i) => pinSpot(i, base));
    pins.forEach((pin, i) => {
      const fall = dropped[i];
      const pulled = seg(3.66 + i * 0.09, 3.86 + i * 0.09);
      const hop =
        picked[i] > 0 && picked[i] < 1 ? Math.sin(picked[i] * Math.PI) * 24 : 0;
      place(
        pin,
        spots[i][0],
        spots[i][1] - (1 - fall) * 420 - hop - pulled * 320,
        mix(1, 1.25, close),
        (1 - fall) * -28 + [9, -10, 7][i] + pulled * 40,
        worldOpacity * clamp(fall * 4) * (1 - pulled),
      );
    });

    // 티켓: 핀 아래에서 나와 모이고, 쌓이고, 한꺼번에 넘어갔다가 끝에 보관함으로 들어간다
    const merge = seg(2.62, 2.84);
    tickets.forEach((ticket, i) => {
      const born = clamp((t - [0.54, 1.1, 1.52][i]) / 0.16);
      const pop = born ? outBack(born) : 0;
      const parkAt = [0.86, 1.28, 1.7][i];
      const park = seg(parkAt, parkAt + 0.2);
      const gather = seg(1.86 + i * 0.06, 2.14 + i * 0.06);
      const straight = 1 - seg(2.4, 2.6);
      if (t <= 4.3) {
        const tx = mix(mix(320, [122, 320, 518][i], park), 320, gather);
        const ty = mix(
          mix(mix(330, 408, pop), 574, park),
          320 + (i - 1) * 146,
          gather,
        );
        const rot = mix(
          mix((1 - born) * -10, [-4, 2, -2][i], park),
          [-3, 2, -1.5][i],
          gather,
        );
        place(
          ticket,
          tx,
          mix(ty, 310, merge),
          mix(pop * mix(1, 0.5, park), 1, gather),
          rot * straight,
          clamp(born * 5) * (1 - seg(2.8, 2.86)),
        );
      } else {
        const fall = seg(4.5 + i * 0.08, 4.68 + i * 0.08, linear);
        place(
          ticket,
          [222, 418, 320][i],
          mix(-120, [404, 396, 376][i], outBack(fall)),
          0.92,
          mix([-24, 20, -12][i], [-7, 8, -1][i], fall),
          fall > 0 ? 1 : 0,
        );
      }
      approvals[i].style.opacity = t > 4.3 ? '1' : '0';
    });

    // 실로 묶어 넘기면 원인과 고친 줄이 나온다
    const tie = seg(2.36, 2.62);
    loop.setAttribute('y', String(mix(94, 235, merge)));
    loop.setAttribute('height', String(mix(452, 150, merge)));
    string.style.strokeDashoffset = String(1 - tie);
    string.style.opacity = String(tie ? 1 - seg(2.8, 2.88) : 0);
    const shown = clamp((t - 2.8) / 0.16);
    place(
      issue,
      0,
      -seg(3.22, 3.42) * 700,
      shown ? mix(0.8, 1, outBack(shown)) : 0.8,
      0,
      t < 3.5 ? clamp(shown * 5) : 0,
    );
    diffOld.style.clipPath = `inset(0 ${100 - 100 * seg(2.94, 3.04)}% 0 0)`;
    diffNew.style.clipPath = `inset(0 ${100 - 100 * seg(3.04, 3.2)}% 0 0)`;

    // 검수
    const comparing = seg(3.84, 3.95) * (1 - seg(4.28, 4.36));
    place(compare, 0, (1 - comparing) * -20, 1, 0, comparing);
    const pressed = clamp((t - 4) / 0.05);
    stamp.style.opacity = String(clamp(pressed * 2));
    stamp.style.transform = `rotate(-11deg) scale(${mix(3.2, 1, pressed ** 2)})`;

    // 보관함, 그리고 Archive 구역으로 이어지는 반전 면
    const raised = seg(4.32, 4.5, outQuart);
    box.forEach((part) =>
      place(part, 0, (1 - raised) * 280, 1, 0, raised ? 1 : 0),
    );
    const v = view.getBoundingClientRect();
    const s = stage.getBoundingClientRect();
    const full = Math.hypot(s.width, s.height);
    const ending = t > 4.3;
    const radius =
      full * (ending ? seg(5, 5.3) : seg(1.88, 2.14) * (1 - seg(3.26, 3.5)));
    const cx = v.left - s.left + v.width / 2;
    const cy = v.top - s.top + v.height / 2 + (ending ? 205 * scale : 0);
    night.style.clipPath = `circle(${radius}px at ${cx}px ${cy}px)`;
    view.style.opacity = String(1 - seg(5.12, 5.24));

    captions.forEach(({ node, from, to }, i) => {
      const enter = clamp((t - from) / 0.12);
      const exit = clamp((t - to) / 0.1);
      const opacity = enter * (1 - exit);
      node.style.opacity = String(opacity);
      // 버튼이 있는 첫 문구만 초점에서도 뺀다. 나머지는 화면 낭독기가 언제나 읽을 수 있게 둔다
      if (i === 0)
        node.style.visibility = opacity < 0.02 ? 'hidden' : 'visible';
      node.style.transform = `translateY(${t < to ? (1 - enter) * 34 : exit * -34}px)`;
    });
    railButtons.forEach((button, i) =>
      button.style.setProperty('--k', String(sceneProgress(SCENES[i], t))),
    );
    const railOpacity = 1 - seg(5, 5.1);
    rail.style.opacity = String(railOpacity);
    rail.style.visibility = railOpacity < 0.02 ? 'hidden' : 'visible';
  };

  const travel = () => film.offsetHeight - stage.offsetHeight;

  const target = () => {
    const at =
      clamp(-film.getBoundingClientRect().top / travel()) * FILM_LENGTH;
    return reduced.matches ? nearestStill(at) : at;
  };

  const dropPins = (now: number) => {
    introStart ??= now;
    const elapsed = now - introStart;
    introDone = elapsed > INTRO_END || reduced.matches;
    dropped = [0, 1, 2].map((i) => {
      const k = introDone
        ? 1
        : clamp((elapsed - PIN_DELAY - i * PIN_STAGGER) / PIN_FALL);
      return k < 0.72
        ? (k / 0.72) ** 2.4
        : 1 - Math.sin(((k - 0.72) / 0.28) * Math.PI) * 0.05;
    });
  };

  const tick = (now: number) => {
    const goal = target();
    const settled = reduced.matches || Math.abs(goal - t) < 0.0008;
    t = settled ? goal : t + (goal - t) * 0.16;
    if (!introDone) dropPins(now);
    draw();
    frame = introDone && settled ? 0 : requestAnimationFrame(tick);
  };

  // 움직일 것이 있을 때만 프레임을 돈다
  const wake = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };

  const remeasure = () => {
    measure();
    wake();
  };

  const events = new AbortController();
  const { signal } = events;
  addEventListener('scroll', wake, { passive: true, signal });
  addEventListener('resize', remeasure, { signal });
  reduced.addEventListener('change', wake, { signal });
  stage.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse' || t > 0.5 || reduced.matches) return;
      pointer = {
        x: (e.clientX / innerWidth) * 2 - 1,
        y: (e.clientY / innerHeight) * 2 - 1,
      };
      wake();
    },
    { signal },
  );
  railButtons.forEach((button, i) =>
    button.addEventListener(
      'click',
      () =>
        scrollTo({
          top: film.offsetTop + (travel() * SCENES[i].goTo) / FILM_LENGTH,
          behavior: reduced.matches ? 'instant' : 'smooth',
        }),
      { signal },
    ),
  );

  if (introDone) dropped = [1, 1, 1];
  remeasure();
  void document.fonts?.ready.then(() => {
    if (!signal.aborted) remeasure();
  });

  return () => {
    events.abort();
    cancelAnimationFrame(frame);
  };
}

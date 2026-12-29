import { BRAND, sameSelectors, selectorsOf } from '@pinproof/shared';
import {
  buildSelector,
  elementsInRect,
  textsInRect,
  findBySelector,
  friendlyName,
  outerHtmlPreview,
  quoteFromSelection,
  tableSummary,
  truncate,
  visibleText,
} from '@/lib/dom';
import {
  BRIDGE_KEY,
  BridgeRequest,
  BridgeResponse,
  EvidenceEdit,
  MeasureReply,
  MarkerInfo,
  OverlayState,
  PANEL_PORT,
  PickMode,
  PortToContent,
  PortToPanel,
  TARGET_ATTR,
  ToContent,
  ToPanel,
} from '@/lib/messages';
import { BADGE, badgeSpots } from '@/lib/badges';
import { MeasuredGap, measureGaps } from '@/lib/gaps';
import { pagePath } from '@/lib/markdown';
import { elementStyle, hoverProps, layoutParent } from '@/lib/style';
import type { MeasuredStyle } from '@/lib/styleDiff';
import { currentRoute } from '@/lib/pending-requests';
import { ComponentInfo, Evidence } from '@/lib/types';
import { ChordTaps } from './chordTaps';
import { Freezer } from './freezer';
import { GapLines } from './gapLines';
import { Markers } from './markers';
import { Outlines } from './outlines';
import { Box, pickedHead, Popover, PopoverHead } from './popover';
import { OVERLAY_CSS } from './style';
import { applyTheme, loadTheme, onThemeChange } from '@/lib/theme';
import { Toolbar } from './toolbar';
import { OverlayLayer } from './layer';

/** 텍스트 모드 동안 페이지 핸들러에 닿지 않게 하는 이벤트. 글자 선택을 막는 데 흔히 쓰인다 */
const SELECT_GUARDS = ['selectstart', 'mousedown', 'dragstart'] as const;

export default defineContentScript({
  matches: ['http://localhost/*', 'http://127.0.0.1/*'],
  runAt: 'document_idle',
  main() {
    new Picker().init();
  },
});

const uid = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const nextFrame = () =>
  new Promise<void>((r) => requestAnimationFrame(() => r()));

/** isolated world → MAIN world 요청 */
function bridge<T>(
  req: Omit<BridgeRequest, 'key' | 'dir' | 'id'>,
  timeoutMs = 400,
): Promise<T | null> {
  return new Promise((resolve) => {
    const id = uid();
    const timer = setTimeout(() => {
      window.removeEventListener('message', onMsg);
      resolve(null);
    }, timeoutMs);
    function onMsg(ev: MessageEvent) {
      const msg = ev.data as BridgeResponse;
      if (
        ev.source !== window ||
        !msg ||
        msg.key !== BRIDGE_KEY ||
        msg.dir !== 'res' ||
        msg.id !== id
      )
        return;
      clearTimeout(timer);
      window.removeEventListener('message', onMsg);
      resolve(msg.data as T);
    }
    window.addEventListener('message', onMsg);
    window.postMessage(
      { ...req, key: BRIDGE_KEY, dir: 'req', id },
      location.origin,
    );
  });
}

async function componentFor(el: Element): Promise<ComponentInfo | null> {
  const nonce = uid();
  el.setAttribute(TARGET_ATTR, nonce);
  try {
    // 첫 조회는 소스맵을 받아오느라 느릴 수 있다(이후 캐시)
    return await bridge<ComponentInfo>(
      { op: 'component', target: nonce } as never,
      2000,
    );
  } finally {
    el.removeAttribute(TARGET_ATTR);
  }
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [head, b64] = dataUrl.split(',');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], {
    type: head.match(/data:(.*?);/)?.[1] ?? 'image/png',
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

const clamp01 = (v: number) =>
  Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5;

/** 요소마다 지금 화면에 보이는 부분이 있는지. 스크롤 상자에 가려진 것도 안 보이는 것으로 본다 */
function visibleOf(els: Element[]): Promise<boolean[]> {
  return new Promise((resolve) => {
    const io = new IntersectionObserver((entries) => {
      io.disconnect();
      const seen = new Map(
        entries.map((e) => [
          e.target,
          e.intersectionRect.width > 0 && e.intersectionRect.height > 0,
        ]),
      );
      resolve(els.map((el) => seen.get(el) ?? false));
    });
    for (const el of els) io.observe(el);
  });
}

function chainText(c?: ComponentInfo | null): string | undefined {
  return c && c.chain.length ? c.chain.slice(0, 3).join(' › ') : undefined;
}

function sourceText(c?: ComponentInfo | null): string | undefined {
  return c?.source ? `${c.source}${c.sourceApprox ? ' 근처' : ''}` : undefined;
}

class Picker {
  private host!: HTMLElement;
  private root!: ShadowRoot;
  private box!: HTMLElement;
  private label!: HTMLElement;
  private gapLines!: GapLines;
  private toastEl!: HTMLElement;
  private catcher!: HTMLElement;
  private dragRect!: HTMLElement;
  private toolbar!: Toolbar;
  private freezer!: Freezer;
  private chordTaps = new ChordTaps();
  private popover!: Popover;
  /** 패널로 보내고 아직 답을 받지 못한 담기 수 */
  private delivering = 0;
  private markers!: Markers;

  /** 사이드 패널과의 연결. 있을 때만 툴바·마커를 보여준다 */
  private port: chrome.runtime.Port | null = null;
  private state: OverlayState | null = null;
  private markersHidden = false;
  /** 방금 담기를 확정한 증거. 패널이 상태를 돌려주면 그 마커에 꽂힘 애니메이션 */
  private dropUid: string | null = null;

  private mode: PickMode | null = null;
  /** 텍스트 모드 동안만 붙이는, 페이지의 선택 막기를 푸는 시트. CSSOM 이라 페이지 CSP 에 막히지 않는다 */
  private unlockSheet: CSSStyleSheet | null = null;
  private interaction: 'select' | 'page' = 'select';
  private pointer: { x: number; y: number } | null = null;
  private current: Element | null = null;
  /** Shift 를 누른 채 고른 요소(고른 순서)와 고른 자리. Shift 를 떼면 한 항목으로 담는다 */
  private picks: { el: Element; x: number; y: number }[] = [];
  private outlines!: Outlines;
  private lastMouseTarget: Element | null = null;
  private downPath: Element[] = [];
  /** 간격을 잰 자리. 매 프레임 다시 재지 않고 대상이 움직였을 때만 잰다 */
  private boxAt = '';
  private gaps: MeasuredGap[] = [];
  private labelCache = new WeakMap<Element, string>();
  private dragStart: { x: number; y: number } | null = null;
  private lastUrl = location.href;
  private busy = false;
  private pendingWarning: string | null = null;

  init() {
    this.mountUi();
    chrome.runtime.onMessage.addListener(
      (msg: ToContent, _sender, sendResponse) => {
        switch (msg.type) {
          case 'bn:start':
            this.start(msg.mode);
            sendResponse({ ok: true });
            return;
          case 'bn:stop':
            this.stop();
            sendResponse({ ok: true });
            return;
          case 'bn:drafting':
            sendResponse({
              drafting: this.popover.hasDraft || this.delivering > 0,
            });
            return;
          case 'bn:flash':
            sendResponse({ found: this.flash(msg.selectors, msg.uid) });
            return;
          case 'bn:measure':
            this.measure(msg.selector, msg.tag).then((measured) =>
              sendResponse({ measured } satisfies MeasureReply),
            );
            return true;
        }
      },
    );

    // 사이드 패널이 열리면 포트로 이어진다. 끊기면(패널 닫힘·다른 탭) 툴바·마커를 거둔다
    chrome.runtime.onConnect.addListener((port) => {
      if (port.name !== PANEL_PORT) return;
      this.port?.disconnect();
      this.port = port;
      port.onMessage.addListener((msg: PortToContent) => {
        if (msg.type === 'bn:state') this.applyState(msg.state);
      });
      port.onDisconnect.addListener(() => {
        if (this.port !== port) return;
        this.port = null;
        this.state = null;
        this.stop();
        this.setFrozen(false);
        this.popover.close(false);
        this.markers.clear();
        this.toolbar.hide();
      });
      this.postSize();
      this.toolbar.show();
    });

    // 단축키: Alt+Shift+E/T/R 모드, H 마커 숨기기, F 또는 Ctrl+Alt 두 번 화면 멈추기 (입력 중에는 무시)
    window.addEventListener(
      'keydown',
      (e) => {
        if (this.isTyping(e)) return this.chordTaps.reset();
        this.chordTaps.onDown(e);
        if (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey) {
          const map: Record<string, PickMode> = {
            KeyE: 'element',
            KeyT: 'text',
            KeyR: 'region',
          };
          const m = map[e.code];
          if (!m && e.code !== 'KeyH' && e.code !== 'KeyF') return;
          e.preventDefault();
          if (!this.port) {
            this.toast(
              `${BRAND} 사이드 패널을 먼저 열어주세요 (Alt+Shift+B)`,
              'warn',
            );
            return;
          }
          if (e.code === 'KeyH') this.toggleMarkers();
          else if (e.code === 'KeyF') this.setFrozen(!this.freezer.on);
          else this.toggleMode(m);
        }
      },
      true,
    );

    window.addEventListener(
      'keyup',
      (e) => {
        if (this.chordTaps.onUp(e) && this.port)
          this.setFrozen(!this.freezer.on);
      },
      true,
    );
    for (const t of ['pointerdown', 'blur'] as const)
      window.addEventListener(t, () => this.chordTaps.reset(), true);

    window.addEventListener('resize', () => this.postSize());

    // SPA route 변경 감지 → 패널에 현재 URL을 알린다
    setInterval(() => {
      if (location.href !== this.lastUrl) {
        this.lastUrl = location.href;
        // 옮겨 간 화면의 등장 애니메이션까지 멈추면 빈 화면으로 보인다
        this.setFrozen(false);
        this.hello();
      }
    }, 400);
    this.hello();

    const loop = () => {
      this.freezer.hold();
      if (this.current && this.mode === 'element')
        this.positionBox(this.current);
      this.outlines.tick();
      if (this.port) {
        this.markers.tick();
        this.popover.tick();
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /** 패널에 지금 화면(뷰포트)의 크기를 알린다 */
  private postSize() {
    this.port?.postMessage({
      type: 'bn:size',
      size: { width: innerWidth, height: innerHeight },
    } satisfies PortToPanel);
  }

  private hello() {
    this.send({ type: 'bn:hello', url: location.href }).catch(() => {});
  }

  private send(msg: ToPanel): Promise<unknown> {
    return chrome.runtime.sendMessage(msg);
  }

  private isTyping(e: Event): boolean {
    const t = (e.composedPath()[0] ?? e.target) as HTMLElement | null;
    if (!t || !(t instanceof HTMLElement)) return false;
    return t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
  }

  // ---------- UI ----------
  private mountUi() {
    this.host = document.createElement('pinproof-overlay');
    this.host.style.cssText =
      'all: initial; position: fixed; inset: 0; margin: 0; border: 0; padding: 0; width: auto; height: auto; overflow: visible; background: transparent; pointer-events: none; z-index: 2147483647;';
    this.root = this.host.attachShadow({ mode: 'open' });
    // 테마: 패널에서 고른 값(시스템·라이트·다크)을 따른다
    loadTheme().then((p) => applyTheme(this.host, p));
    onThemeChange((p) => applyTheme(this.host, p));
    this.root.innerHTML = `
      <style>${OVERLAY_CSS}</style>
      <div class="box" hidden></div>
      <div class="label" hidden></div>
      <div class="catcher" hidden><div class="drag" hidden></div></div>
    `;
    this.box = this.root.querySelector('.box')!;
    this.label = this.root.querySelector('.label')!;
    this.gapLines = new GapLines(this.root, this.label);
    this.catcher = this.root.querySelector('.catcher')!;
    this.dragRect = this.root.querySelector('.drag')!;
    this.outlines = new Outlines(this.root);
    // 쌓이는 순서: 마커 < 툴바 < 팝오버(바깥 막 포함) < 경고
    this.markers = new Markers(this.root, (m, pin) => this.editMarker(m, pin));
    this.toolbar = new Toolbar(this.root, {
      onMode: (m) => this.toggleMode(m),
      onToggleMarkers: () => this.toggleMarkers(),
      onToggleFreeze: () => this.setFrozen(!this.freezer.on),
      onStop: () => this.stop(),
    });
    this.freezer = new Freezer(this.root);
    this.popover = new Popover(this.root);
    this.toastEl = document.createElement('div');
    this.toastEl.className = 'toast';
    this.toastEl.hidden = true;
    this.root.appendChild(this.toastEl);
    new OverlayLayer(this.host);

    this.catcher.addEventListener('mousedown', this.onDragStart);
  }

  private applyState(state: OverlayState) {
    this.state = state;
    this.toolbar.setState(state);
    const drop =
      this.dropUid && state.markers.some((m) => m.uid === this.dropUid)
        ? this.dropUid
        : null;
    if (drop) this.dropUid = null;
    this.markers.set(state.markers, drop);
  }

  private toggleMode(m: PickMode) {
    if (this.mode === m) this.stop();
    else this.start(m);
  }

  private setFrozen(on: boolean) {
    if (on) this.freezer.freeze();
    else this.freezer.release();
    this.toolbar.setFrozen(on);
  }

  private toggleMarkers() {
    this.markersHidden = !this.markersHidden;
    this.markers.setHidden(this.markersHidden);
    this.toolbar.setMarkersHidden(this.markersHidden);
  }

  /** 담길 곳: 마지막에 쓴 카테고리, 고를 수 있는 카테고리, 붙을 번호. 폴더를 연결하지 않았으면 null */
  private destination(): {
    category: string;
    categories: string[];
    num: number;
  } | null {
    const s = this.state;
    return s && s.nextNumber !== null
      ? { category: s.category, categories: s.categories, num: s.nextNumber }
      : null;
  }

  /** 지금 주소(경로 + ?쿼리 + #해시)에서 같은 대상을 이미 담았으면 그 마커 */
  private existingMarker(
    kind: 'element' | 'text',
    selectors: string[],
    quote?: string,
  ): MarkerInfo | null {
    const page = pagePath(location.href);
    return (
      this.state?.markers.find((m) => {
        if (m.page !== page || !sameSelectors(selectorsOf(m), selectors))
          return false;
        if (kind === 'text') return m.kind === 'text' && m.quote === quote;
        return m.kind === 'element' || m.kind === 'container';
      }) ?? null
    );
  }

  /** 마커를 눌렀을 때(또는 이미 담은 대상을 다시 골랐을 때) 편집 팝오버 */
  private editMarker(m: MarkerInfo, pin?: HTMLElement) {
    const p = this.markers.pointOf(m.uid);
    const el = this.markers.elementOf(m.uid);
    const r = el?.getBoundingClientRect();
    const target: Box = r
      ? { left: r.left, top: r.top, width: r.width, height: r.height }
      : p
        ? { left: p.x - 11, top: p.y - 11, width: 22, height: 22 }
        : pin
          ? (({ left, top, width, height }) => ({ left, top, width, height }))(
              pin.getBoundingClientRect(),
            )
          : { left: innerWidth / 2, top: innerHeight / 3, width: 0, height: 0 };
    this.markers.setEditing(m.uid);
    const send = (edit: EvidenceEdit) =>
      this.send({ type: 'bn:edit', uid: m.uid, edit }).catch(() => {});
    this.popover.openEdit({
      marker: m,
      x: p?.x ?? target.left + target.width / 2,
      target,
      els: m.others?.length ? this.findAll(selectorsOf(m)) : undefined,
      onSave: (note) => send({ action: 'note', note }),
      onDelete: () => send({ action: 'delete' }),
      onClose: () => this.markers.setEditing(null),
    });
  }

  private toast(text: string, kind: 'ok' | 'warn' = 'ok') {
    this.toastEl.textContent = text;
    this.toastEl.dataset.kind = kind;
    this.toastEl.hidden = false;
    clearTimeout((this.toastEl as unknown as { _t: number })._t);
    (this.toastEl as unknown as { _t: number })._t = window.setTimeout(
      () => (this.toastEl.hidden = true),
      2200,
    );
  }

  private positionBox(el: Element) {
    const r = el.getBoundingClientRect();
    const at = [r.left, r.top, r.width, r.height].join();
    if (at !== this.boxAt) {
      this.boxAt = at;
      this.gaps = measureGaps(el, layoutParent(el));
      this.gapLines.show(this.gaps);
    }
    Object.assign(this.box.style, {
      left: `${r.left}px`,
      top: `${r.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
    });
    const labelTop =
      r.top > 26 ? r.top - 24 : Math.min(r.bottom + 4, innerHeight - 24);
    // 이름표가 놓이는 쪽에 간격 숫자가 있으면 그 옆으로 비킨다
    const line = this.gaps.find(
      (g) => g.side === (labelTop < r.top ? 'top' : 'bottom') && g.px >= 1,
    );
    const free = innerWidth - 320;
    let left = Math.min(r.left, free);
    if (line)
      left =
        line.cross + 40 <= free
          ? Math.max(left, line.cross + 40)
          : Math.min(left, line.cross - 8 - this.label.offsetWidth);
    Object.assign(this.label.style, {
      left: `${Math.max(0, left)}px`,
      top: `${labelTop}px`,
    });
  }

  private async setCurrent(el: Element | null) {
    if (el === this.current) return;
    this.current = el;
    this.boxAt = '';
    if (!el) {
      this.gapLines.hide();
      this.box.hidden = true;
      this.label.hidden = true;
      return;
    }
    this.box.hidden = false;
    this.label.hidden = false;
    this.positionBox(el);
    const r = el.getBoundingClientRect();
    const size = `${Math.round(r.width)}×${Math.round(r.height)}`;
    const base = friendlyName(el);
    const cached = this.labelCache.get(el);
    this.label.textContent = `${cached ?? `<${base}>`} · ${size}`;
    if (cached === undefined) {
      const comp = await componentFor(el);
      const text =
        comp && comp.chain.length
          ? `<${base}> in ${comp.chain.slice(0, 2).join(' › ')}`
          : `<${base}>`;
      this.labelCache.set(el, text);
      if (this.current === el) this.label.textContent = `${text} · ${size}`;
    }
  }

  // ---------- 모드 ----------
  start(mode: PickMode) {
    this.stop(false);
    this.mode = mode;
    if (mode === 'element') {
      for (const t of ['mousemove'] as const)
        window.addEventListener(t, this.onMove, true);
      for (const t of [
        'pointerdown',
        'mousedown',
        'mouseup',
        'pointerup',
        'click',
        'dblclick',
        'contextmenu',
      ] as const) {
        window.addEventListener(t, this.onBlock, true);
      }
      document.documentElement.style.cursor = 'crosshair';
      window.addEventListener('keyup', this.onKeyUp, true);
      window.addEventListener('blur', this.onWindowBlur);
    } else if (mode === 'text') {
      window.addEventListener('mouseup', this.onTextUp, true);
      this.unlockSelection();
    } else {
      this.catcher.hidden = false;
    }
    window.addEventListener('keydown', this.onKey, true);
    this.toolbar.setMode(mode);
    this.send({ type: 'bn:mode', mode }).catch(() => {});
  }

  /** notify 가 false 면 다른 모드로 바꾸는 중이라 멈춘 화면을 그대로 둔다 */
  stop(notify = true) {
    if (!this.mode) return;
    window.removeEventListener('mousemove', this.onMove, true);
    for (const t of [
      'pointerdown',
      'mousedown',
      'mouseup',
      'pointerup',
      'click',
      'dblclick',
      'contextmenu',
    ] as const) {
      window.removeEventListener(t, this.onBlock, true);
    }
    window.removeEventListener('mouseup', this.onTextUp, true);
    this.relockSelection();
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('blur', this.onWindowBlur);
    document.documentElement.style.cursor = '';
    this.catcher.hidden = true;
    this.dragRect.hidden = true;
    this.popover.close(false);
    this.setPicks([]);
    this.setCurrent(null);
    this.downPath = [];
    this.lastMouseTarget = null;
    this.pointer = null;
    this.interaction = 'select';
    this.mode = null;
    this.toolbar.setMode(null);
    if (!notify) return;
    this.setFrozen(false);
    this.send({ type: 'bn:mode', mode: null }).catch(() => {});
  }

  /**
   * 텍스트 모드 동안 `user-select: none` 과 JS 의 선택 막기(selectstart · mousedown 의 preventDefault)를 푼다.
   * 스타일은 레이아웃에 닿지 않는 속성만 바꾸고, 모드를 끄면 시트와 리스너를 떼어 페이지가 원래대로 돌아온다.
   */
  private unlockSelection() {
    if (!this.unlockSheet) {
      this.unlockSheet = new CSSStyleSheet();
      this.unlockSheet.replaceSync(
        '* { user-select: text !important; -webkit-user-select: text !important; -webkit-user-drag: none !important; }',
      );
    }
    if (!document.adoptedStyleSheets.includes(this.unlockSheet)) {
      document.adoptedStyleSheets = [
        ...document.adoptedStyleSheets,
        this.unlockSheet,
      ];
    }
    for (const t of SELECT_GUARDS)
      window.addEventListener(t, this.onSelectGuard, true);
  }

  private relockSelection() {
    const sheet = this.unlockSheet;
    if (sheet && document.adoptedStyleSheets.includes(sheet)) {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (s) => s !== sheet,
      );
    }
    for (const t of SELECT_GUARDS)
      window.removeEventListener(t, this.onSelectGuard, true);
  }

  /** 페이지 핸들러가 선택을 막지 못하게 캡처 단계에서 전파를 끊는다. 툴바 · 팝오버 안의 이벤트는 그대로 둔다 */
  private onSelectGuard = (e: Event) => {
    if (e.composedPath().includes(this.host)) return;
    if (e.type === 'mousedown' && (e as MouseEvent).button !== 0) return;
    e.stopImmediatePropagation();
  };

  private targetFrom(e: Event): Element | null {
    const path = e.composedPath();
    if (path.includes(this.host)) return null;
    const t = path[0];
    return t instanceof Element ? t : null;
  }

  private onMove = (e: MouseEvent) => {
    this.pointer = { x: e.clientX, y: e.clientY };
    // 다른 창에서 Shift 를 떼어 keyup 을 받지 못한 경우
    if (!e.shiftKey) this.commitPicks();
    const t = this.targetFrom(e);
    if (!t || t === this.lastMouseTarget) return;
    this.lastMouseTarget = t;
    this.downPath = [];
    if (this.interaction === 'select') this.setCurrent(t);
  };

  private setInteraction(interaction: 'select' | 'page') {
    if (this.mode !== 'element' || this.interaction === interaction) return;
    this.interaction = interaction;
    document.documentElement.style.cursor =
      interaction === 'page' ? '' : 'crosshair';
    this.toolbar.setPageInteraction(interaction === 'page');
    const target =
      interaction === 'select' && this.pointer
        ? document.elementFromPoint(this.pointer.x, this.pointer.y)
        : null;
    this.lastMouseTarget = target && target !== this.host ? target : null;
    this.downPath = [];
    this.setCurrent(this.lastMouseTarget);
  }

  private onKeyUp = (e: KeyboardEvent) => {
    if (e.key === 'Shift') return this.commitPicks();
    if (e.key !== 'Alt') return;
    e.preventDefault();
    this.setInteraction('select');
  };

  private onWindowBlur = () => this.setInteraction('select');

  /**
   * 요소 모드에서는 앱이 클릭에 반응하지 않도록 포인터 이벤트를 막고, click에서 담는다.
   * (담기를 별도 click 리스너로 두면 여기의 stopImmediatePropagation에 막혀 실행되지 않는다)
   */
  private onBlock = (e: Event) => {
    if (e.composedPath().includes(this.host)) return;
    if (this.interaction === 'page') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type === 'click' && !this.popover.isOpen) {
      const t = this.current ?? this.targetFrom(e);
      const { clientX: x, clientY: y, shiftKey } = e as MouseEvent;
      if (t && shiftKey) this.togglePick(t, { x, y });
      else if (t) this.captureElement(t, { x, y });
    }
  };

  private onKey = (e: KeyboardEvent) => {
    if (
      this.mode === 'element' &&
      !this.popover.isOpen &&
      e.key === 'Alt' &&
      !e.shiftKey &&
      !e.ctrlKey &&
      !e.metaKey
    ) {
      e.preventDefault();
      this.setInteraction('page');
      return;
    }
    if (this.interaction === 'page' && e.key !== 'Escape') return;
    if (this.isTyping(e) || this.popover.isOpen) return;
    // 모드 선택 메뉴가 열려 있으면 Esc 는 메뉴만 닫는다(모드는 그대로)
    if (e.key === 'Escape' && this.toolbar.closeMenu()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    // 메뉴가 열린 동안 화살표·Enter 는 메뉴 항목에 쓰이게 둔다(페이지 요소를 옮기거나 담지 않음)
    if (this.toolbar.menuOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      // 여러 개를 고르던 중이면 고른 것만 비운다
      if (this.picks.length) this.setPicks([]);
      else this.stop();
      return;
    }
    if (this.mode !== 'element' || !this.current) return;
    const cur = this.current;
    let next: Element | null = null;
    switch (e.key) {
      case 'ArrowUp':
        if (
          cur.parentElement &&
          cur.parentElement !== document.documentElement
        ) {
          this.downPath.push(cur);
          next = cur.parentElement;
        }
        break;
      case 'ArrowDown': {
        const back = this.downPath.pop();
        next = back && cur.contains(back) ? back : cur.firstElementChild;
        break;
      }
      case 'ArrowLeft':
        next = cur.previousElementSibling;
        this.downPath = [];
        break;
      case 'ArrowRight':
        next = cur.nextElementSibling;
        this.downPath = [];
        break;
      case 'Enter': {
        e.preventDefault();
        e.stopImmediatePropagation();
        const r = cur.getBoundingClientRect();
        const at = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        if (!e.shiftKey) this.captureElement(cur, at);
        else if (!e.repeat) this.togglePick(cur, at);
        return;
      }
      default:
        return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (next && !this.host.contains(next)) this.setCurrent(next);
  };

  // ---------- 여러 요소 고르기 ----------
  private setPicks(picks: typeof this.picks) {
    if (!picks.length && !this.picks.length) return;
    this.picks = picks;
    this.outlines.show(picks.map((p) => p.el));
    this.toolbar.setPicked(picks.length);
  }

  private togglePick(el: Element, at: { x: number; y: number }) {
    if (this.busy) return;
    const rest = this.picks.filter((p) => p.el !== el);
    this.setPicks(
      rest.length < this.picks.length ? rest : [...rest, { el, ...at }],
    );
  }

  /** 고른 요소를 담는다. 하나만 골랐으면 그냥 클릭한 것과 같다 */
  private async commitPicks() {
    if (!this.picks.length || this.busy || this.popover.isOpen) return;
    const picks = this.picks.filter((p) => p.el.isConnected);
    if (picks.length > 1) await this.capturePicks(picks);
    else if (picks.length) await this.captureElement(picks[0].el, picks[0]);
    this.setPicks([]);
  }

  /** 글자를 드래그해 놓으면 바로 그 자리에 팝오버 */
  private onTextUp = (e: MouseEvent) => {
    if (e.composedPath().includes(this.host) || this.popover.isOpen) return;
    setTimeout(() => {
      const sel = window.getSelection();
      const quote = sel ? quoteFromSelection(sel) : null;
      if (!sel || !quote) return;
      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      const node = range.commonAncestorContainer;
      const container = (
        node.nodeType === 1 ? (node as Element) : node.parentElement
      )!;
      this.captureText(quote, rect, container);
    }, 0);
  };

  private onDragStart = (e: MouseEvent) => {
    e.preventDefault();
    this.dragStart = { x: e.clientX, y: e.clientY };
    this.dragRect.hidden = false;
    this.updateDrag(e);
    const move = (ev: MouseEvent) => this.updateDrag(ev);
    const up = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', move, true);
      window.removeEventListener('mouseup', up, true);
      const r = this.dragBox(ev);
      this.dragRect.hidden = true;
      this.dragStart = null;
      if (r.width >= 8 && r.height >= 8) this.captureRegion(r);
    };
    window.addEventListener('mousemove', move, true);
    window.addEventListener('mouseup', up, true);
  };

  private dragBox(e: MouseEvent): Box {
    const s = this.dragStart!;
    return {
      left: Math.min(s.x, e.clientX),
      top: Math.min(s.y, e.clientY),
      width: Math.abs(e.clientX - s.x),
      height: Math.abs(e.clientY - s.y),
    };
  }

  private updateDrag(e: MouseEvent) {
    const r = this.dragBox(e);
    Object.assign(this.dragRect.style, {
      left: `${r.left}px`,
      top: `${r.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
    });
    this.dragRect.dataset.size = `${Math.round(r.width)}×${Math.round(r.height)}`;
  }

  // ---------- 캡처 ----------
  private base(kind: Evidence['kind']): Evidence {
    return {
      uid: uid(),
      kind,
      url: location.href,
      route: currentRoute(),
      capturedAt: Date.now(),
      viewportWidth: innerWidth,
      pageTitle: document.title,
      note: '',
    };
  }

  /** 오버레이를 숨기고 보이는 화면을 찍어 rect 주변만 잘라내고 테두리를 그린다 */
  private screenshotWarned = false;

  /** 여러 개를 넘기면 모두 들어가게 자르고 요소마다 번호를 붙인다. 화면 밖 요소는 자리에 null 을 둔다 */
  private async screenshot(
    ...rects: (Box | null)[]
  ): Promise<string | undefined> {
    const { dataUrl, error } = await this.shoot(rects);
    if (error && /activeTab|all_urls/.test(error) && !this.screenshotWarned) {
      this.screenshotWarned = true;
      this.pendingWarning = `스크린샷 없이 담았습니다. 툴바의 ${BRAND} 아이콘(Alt+Shift+B)을 한 번 누르면 이 탭에서 스크린샷이 켜집니다.`;
    }
    return dataUrl;
  }

  private async shoot(
    rects: (Box | null)[],
  ): Promise<{ dataUrl?: string; error?: string }> {
    const boxes = rects.flatMap((r, i) =>
      r
        ? [
            {
              x: r.left,
              y: r.top,
              right: r.left + r.width,
              bottom: r.top + r.height,
              num: i + 1,
            },
          ]
        : [],
    );
    if (!boxes.length) return {};
    const prev = this.host.style.display;
    this.host.style.display = 'none';
    await nextFrame();
    await nextFrame();
    let res: { dataUrl?: string; error?: string } | undefined;
    try {
      res = await chrome.runtime.sendMessage({ type: 'bn:screenshot' });
    } finally {
      this.host.style.display = prev;
    }
    if (!res?.dataUrl) return { error: res?.error };
    const img = await createImageBitmap(dataUrlToBlob(res.dataUrl));
    const scale = img.width / innerWidth;
    const pad = 16;
    const x0 = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
    const y0 = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
    const x1 = Math.min(
      innerWidth,
      Math.max(...boxes.map((b) => b.right)) + pad,
    );
    const y1 = Math.min(
      innerHeight,
      Math.max(...boxes.map((b) => b.bottom)) + pad,
    );
    if (x1 <= x0 || y1 <= y0) return {};
    const sw = (x1 - x0) * scale;
    const sh = (y1 - y0) * scale;
    const out = Math.min(1, 1600 / sw);
    const canvas = new OffscreenCanvas(
      Math.round(sw * out),
      Math.round(sh * out),
    );
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(
      img,
      x0 * scale,
      y0 * scale,
      sw,
      sh,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    const k = scale * out;
    // 무채색 두 겹: 바깥 흰 선 위에 검은 선. 밝은·어두운 화면 어디서나 보인다
    const w = Math.max(2, 2 * k);
    for (const b of boxes) {
      const r = [
        (b.x - x0) * k,
        (b.y - y0) * k,
        (b.right - b.x) * k,
        (b.bottom - b.y) * k,
      ] as const;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = w + 2 * Math.max(1, k);
      ctx.strokeRect(...r);
      ctx.strokeStyle = '#111112';
      ctx.lineWidth = w;
      ctx.strokeRect(...r);
    }
    if (rects.length > 1) {
      ctx.font = `600 ${11 * k}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      badgeSpots(boxes).forEach((s, i) => {
        const [x, y, side] = [(s.x - x0) * k, (s.y - y0) * k, BADGE * k];
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x - k, y - k, side + 2 * k, side + 2 * k);
        ctx.fillStyle = '#111112';
        ctx.fillRect(x, y, side, side);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(String(boxes[i].num), x + side / 2, y + side / 2);
      });
    }
    return {
      dataUrl: await blobToDataUrl(
        await canvas.convertToBlob({ type: 'image/png' }),
      ),
    };
  }

  /** 패널로 보낸다. 페이지에는 마커(패널이 상태를 돌려줄 때)와 경고만 보인다 */
  private async deliver(evidence: Evidence, category?: string) {
    this.delivering++;
    try {
      await this.send({ type: 'bn:captured', evidence, category });
      if (this.pendingWarning) {
        this.toast(this.pendingWarning, 'warn');
        this.pendingWarning = null;
      }
    } catch {
      this.toast(`${BRAND} 사이드 패널을 먼저 열어주세요`, 'warn');
    } finally {
      this.delivering--;
    }
  }

  private async describe(el: Element): Promise<Partial<Evidence>> {
    const style = elementStyle(el);
    const table = tableSummary(el);
    const text = visibleText(el);
    const component = await componentFor(el);
    return {
      selector: buildSelector(el),
      tag: el.tagName.toLowerCase(),
      label: friendlyName(el),
      text: truncate(text, table ? 300 : 500),
      html: outerHtmlPreview(el),
      style,
      table,
      component: component ?? undefined,
    };
  }

  /**
   * 팝오버를 띄우고 메모를 받는다. 스크린샷은 팝오버를 띄우기 전에(오버레이를 숨기고) 찍어 둔다.
   * Enter·담기 → 고른 카테고리로 패널에 보냄, Esc·취소·바깥 클릭 → 버림.
   */
  private ask(
    ev: Evidence,
    head: PopoverHead,
    x: number,
    target: Box,
    pin: { x: number; y: number } | undefined,
    el?: Element,
    done?: () => void,
    els?: Element[],
  ) {
    this.setCurrent(null);
    // 팝오버가 닫힌 뒤 같은 요소 위에서 마우스를 움직여도 하이라이트가 다시 뜨게
    this.lastMouseTarget = null;
    this.popover.openNew({
      head,
      to: this.destination(),
      x,
      target,
      el,
      els,
      pin,
      // 여럿이면 어느 요소의 간격인지 알 수 없다
      gaps: els ? undefined : ev.style?.gaps,
      onSubmit: (note, category) => {
        this.dropUid = ev.uid;
        this.deliver({ ...ev, note }, category);
        done?.();
      },
      onCancel: () => done?.(),
    });
  }

  private async captureElement(el: Element, at: { x: number; y: number }) {
    if (this.busy) return;
    const dup = this.existingMarker('element', [buildSelector(el)]);
    if (dup) {
      this.setCurrent(null);
      this.editMarker(dup);
      return;
    }
    this.busy = true;
    try {
      const info = await this.describe(el);
      const r = el.getBoundingClientRect();
      const ev: Evidence = {
        ...this.base(info.table ? 'container' : 'element'),
        ...info,
      };
      ev.anchor = { x: clamp01((at.x - r.left) / r.width), y: 0 };
      ev.viewTop = r.top;
      ev.screenshot = await this.screenshot(r);
      const quote = info.table
        ? `헤더 ${info.table.headers.length} · 보이는 행 ${info.table.visibleRows}`
        : info.text?.slice(0, 40) || undefined;
      const box = {
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
      };
      this.ask(
        ev,
        {
          name: `<${info.label ?? info.tag}>`,
          quote,
          meta: chainText(info.component),
          src: sourceText(info.component) ?? info.selector,
        },
        at.x,
        box,
        { x: at.x, y: r.top },
        el,
      );
    } finally {
      this.busy = false;
    }
  }

  /** 고른 요소들을 항목 하나로. 스크린샷은 지금 보이는 화면이라, 화면 밖 요소는 번호만 적어 둔다 */
  private async capturePicks(picks: { el: Element; x: number; y: number }[]) {
    const els = picks.map((p) => p.el);
    const dup = this.existingMarker('element', els.map(buildSelector));
    if (dup) {
      this.setCurrent(null);
      this.editMarker(dup);
      return;
    }
    this.busy = true;
    try {
      const infos: Partial<Evidence>[] = [];
      // 컴포넌트를 찾는 동안 요소에 표시를 달므로, 겹친 요소의 html 에 섞이지 않게 하나씩 읽는다
      for (const el of els) infos.push(await this.describe(el));
      const [info, ...others] = infos;
      const seen = await visibleOf(els);
      const rects = els.map((el) => el.getBoundingClientRect());
      const [first] = rects;
      const ev: Evidence = {
        ...this.base(info.table ? 'container' : 'element'),
        ...info,
        others,
      };
      // 왼쪽 위에는 요소 번호가 있어 마커는 오른쪽 위에 세운다
      ev.anchor = { x: 1, y: 0 };
      ev.viewTop = first.top;
      const unseen = seen.flatMap((v, i) => (v ? [] : [i + 1]));
      if (unseen.length) ev.unseen = unseen;
      ev.screenshot = await this.screenshot(
        ...rects.map((r, i) => (seen[i] ? r : null)),
      );
      // 팝오버는 마지막에 고른 요소 곁에. 그 사이 스크롤로 벗어났으면 보이는 요소 곁에
      const near = seen.lastIndexOf(true);
      const r = rects[near] ?? {
        left: innerWidth / 2,
        top: innerHeight / 3,
        width: 0,
        height: 0,
      };
      const x =
        r.left + clamp01((picks.at(near)!.x - r.left) / r.width) * r.width;
      const box = {
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
      };
      const pin = { x: first.right, y: first.top };
      this.ask(ev, pickedHead(infos), x, box, pin, undefined, undefined, els);
    } finally {
      this.busy = false;
    }
  }

  private async captureText(
    quote: NonNullable<ReturnType<typeof quoteFromSelection>>,
    rect: DOMRect,
    container: Element,
  ) {
    if (this.busy) return;
    const dup = this.existingMarker(
      'text',
      [buildSelector(container)],
      quote.exact,
    );
    if (dup) {
      window.getSelection()?.removeAllRanges();
      this.editMarker(dup);
      return;
    }
    this.busy = true;
    try {
      const info = await this.describe(container);
      const cr = container.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const ev: Evidence = {
        ...this.base('text'),
        selector: info.selector,
        tag: info.tag,
        label: info.label,
        component: info.component,
        style: info.style,
        quote,
        anchor: { x: clamp01((cx - cr.left) / cr.width), y: 0 },
        viewTop: rect.top,
      };
      // 선택 강조색이 찍히면 검수할 때 찍은 화면과 늘 달라 보이므로, 찍는 동안만 선택을 푼다
      const selection = window.getSelection();
      const selected = selection?.rangeCount
        ? selection.getRangeAt(0).cloneRange()
        : null;
      selection?.removeAllRanges();
      ev.screenshot = await this.screenshot(rect);
      if (selected) selection?.addRange(selected);
      const box = {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      };
      const short = quote.exact.replace(/\s+/g, ' ').trim();
      this.ask(
        ev,
        {
          name: `<${info.label ?? info.tag}>`,
          quote: short.length > 40 ? `${short.slice(0, 40)}…` : short,
          meta: chainText(info.component),
          src: sourceText(info.component) ?? info.selector,
        },
        cx,
        box,
        { x: cx, y: cr.top },
        undefined,
        () => window.getSelection()?.removeAllRanges(),
      );
    } finally {
      this.busy = false;
    }
  }

  private async captureRegion(r: Box) {
    if (this.busy) return;
    this.busy = true;
    try {
      const ev: Evidence = {
        ...this.base('region'),
        rect: {
          x: Math.round(r.left),
          y: Math.round(r.top),
          width: Math.round(r.width),
          height: Math.round(r.height),
        },
        children: elementsInRect(
          document,
          { x: r.left, y: r.top, width: r.width, height: r.height },
          this.host,
        ),
        regionTexts: textsInRect(
          document,
          { x: r.left, y: r.top, width: r.width, height: r.height },
          this.host,
        ),
        anchor: {
          x: Math.round(r.left + r.width / 2 + scrollX),
          y: Math.round(r.top + scrollY),
        },
      };
      this.catcher.hidden = true;
      ev.screenshot = await this.screenshot(r);
      const cx = r.left + r.width / 2;
      this.ask(
        ev,
        {
          name: `영역 ${Math.round(r.width)}×${Math.round(r.height)}`,
          meta: `안쪽 요소 ${ev.children?.length ?? 0}개`,
        },
        cx,
        r,
        { x: cx, y: r.top },
        undefined,
        () => (this.catcher.hidden = this.mode !== 'region'),
      );
    } finally {
      this.busy = false;
    }
  }

  // ---------- 강조 (패널 목록 클릭·[해당 페이지로 이동]) ----------
  /** 데이터를 받아 늦게 그리는 화면도 있으므로, 요소가 나타나고 값이 두 번 이어 같을 때까지 기다린다 */
  private async measure(
    selector: string,
    tag?: string,
  ): Promise<MeasuredStyle | null> {
    let last = '';
    let found: MeasuredStyle | null = null;
    for (
      const end = Date.now() + 5000;
      Date.now() < end;
      await new Promise((r) => setTimeout(r, 300))
    ) {
      const el = findBySelector(document, selector);
      if (!el || (tag && el.tagName.toLowerCase() !== tag)) {
        found = null;
        last = '';
        continue;
      }
      const style = elementStyle(el);
      const parent = layoutParent(el);
      found = {
        style,
        viewportWidth: innerWidth,
        hover: {
          own: hoverProps(el),
          parent: parent ? hoverProps(parent) : [],
        },
      };
      const next = JSON.stringify(style);
      if (next === last) break;
      last = next;
    }
    return found;
  }

  private pulse(r: Box) {
    const el = document.createElement('div');
    el.className = 'pulse';
    Object.assign(el.style, {
      left: `${r.left}px`,
      top: `${r.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
    });
    this.root.appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }

  private findAll(selectors: string[]): Element[] {
    return selectors
      .map((s) => findBySelector(document, s))
      .filter((el) => el !== null);
  }

  /** 그 요소로 스크롤한 뒤, 마커가 있으면 마커를 반짝이고 없으면 요소 테두리를 반짝인다. 여러 요소면 마커가 첫 요소에만 있으므로 테두리도 모두 반짝인다 */
  private flash(selectors: string[], uid?: string): boolean {
    const els = this.findAll(selectors);
    const [el] = els;
    if (!el) {
      this.toast('이 페이지에서 요소를 찾지 못했습니다', 'warn');
      return false;
    }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(() => {
      const marked = uid && !this.markersHidden && this.markers.target(uid);
      if (!marked || selectors.length > 1)
        for (const each of els) this.pulse(each.getBoundingClientRect());
    }, 450);
    return true;
  }
}

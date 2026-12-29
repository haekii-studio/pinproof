import { GAP_LABEL, pickedBodies, pickedSelectors } from '@pinproof/shared';
import type { ElementGap, GapSide } from '@pinproof/shared';
import type { ElementStyle } from './types';

/** 항목 md 에 적힌, 담을 때의 스타일 */
export interface SavedStyle {
  style: ElementStyle;
  viewportWidth: number;
  /** 담은 요소의 태그. 고친 화면에서 같은 selector 가 다른 요소를 가리키는지 본다 */
  tag?: string;
}

export interface SavedElement extends SavedStyle {
  /** 고른 순서(1 부터) */
  num: number;
  selector: string;
}

/** 검수할 때 앱 탭에서 읽은 값. hover 는 마우스를 올리면 바뀌는 속성(담을 때는 마우스를 올린 채였다) */
export interface MeasuredStyle {
  style: ElementStyle;
  viewportWidth: number;
  hover: { own: string[]; parent: string[] };
}

export interface StyleChange {
  label: string;
  before: string;
  after: string;
  /** 고쳐서가 아니라 마우스를 올렸다가 뗀 차이일 수 있음 */
  hover: boolean;
}

export type StyleComparison =
  | { state: 'reading' }
  | { state: 'missing' }
  /** width 는 화면 폭이 담을 때와 다를 때만. missing 은 함께 고른 요소 중 찾지 못한 것의 번호 */
  | {
      state: 'done';
      changes: StyleChange[];
      width?: { before: number; after: number };
      missing?: number[];
    };

const cssOf = (text: string): Record<string, string> =>
  Object.fromEntries(
    text
      .replace(/^`+ ?| ?`+$/g, '')
      .split('; ')
      .map((part) => [
        part.slice(0, part.indexOf(': ')),
        part.slice(part.indexOf(': ') + 2),
      ])
      .filter(([prop]) => prop),
  );

const SIDE_OF = Object.fromEntries(
  Object.entries(GAP_LABEL).map(([side, label]) => [label, side as GapSide]),
);

const gapsOf = (text: string): ElementGap[] =>
  [
    ...text.matchAll(
      /(위|오른쪽|아래|왼쪽) ([\d.]+)px (.+?)(?=; (?:위|오른쪽|아래|왼쪽) [\d.]+px |`+$)/g,
    ),
  ].map((m) => ({
    side: SIDE_OF[m[1]],
    px: Number(m[2]),
    to: m[3].trim(),
  }));

/** 고른 요소마다 담을 때의 스타일. 스타일을 담지 않은 항목(영역 · 예전 항목)이면 빈 배열 */
export function savedStylesOf(text: string): SavedElement[] {
  const selectors = pickedSelectors(text);
  const bodies = pickedBodies(text);
  const width = Number(bodies[0].match(/^- 화면 폭: (\d+)px/m)?.[1]);
  if (!width || selectors.length !== bodies.length) return [];
  return bodies.flatMap((body, i) => {
    const saved = savedStyleOf(body, width);
    return saved ? [{ ...saved, num: i + 1, selector: selectors[i] }] : [];
  });
}

/** packages/shared 의 styleLines 가 잇달아 쓰는 줄을 읽는다 */
function savedStyleOf(body: string, viewportWidth: number): SavedStyle | null {
  const m = body.match(
    /^- 크기: ([\d.]+)×([\d.]+)px\r?\n- 스타일: (.+)\r?\n?(?:- 부모 배치: <([^>]+)> (.+)\r?\n?)?(?:- 간격: (.+))?/m,
  );
  if (!m) return null;
  return {
    style: {
      width: Number(m[1]),
      height: Number(m[2]),
      css: cssOf(m[3]),
      parent: m[4] ? { tag: m[4], css: cssOf(m[5]) } : undefined,
      gaps: m[6] ? gapsOf(m[6]) : undefined,
    },
    viewportWidth,
    tag: body.match(/^- 참조: `+ ?<([^>]+)>/m)?.[1],
  };
}

/** 기록에 없는 속성은 기본값이다 */
const DEFAULT = '기본값';
const SIDES = ['border-top', 'border-right', 'border-bottom', 'border-left'];

/** 한쪽만 네 변이 같으면 변마다 펴서 견준다 */
function sides(css: Record<string, string>): Record<string, string> {
  const { border, ...rest } = css;
  return border
    ? { ...rest, ...Object.fromEntries(SIDES.map((s) => [s, border])) }
    : css;
}

function touches(prop: string, hovered: string): boolean {
  if (prop === 'border-radius') return /^border-.*radius$/.test(hovered);
  if (prop === 'gap') return /^(row-|column-)?gap$/.test(hovered);
  return (
    hovered === prop ||
    (hovered.startsWith(`${prop}-`) && !hovered.endsWith('radius'))
  );
}

function changed(
  before: Record<string, string>,
  after: Record<string, string>,
  hovered: string[],
  prefix = '',
): StyleChange[] {
  if (!before.border !== !after.border)
    [before, after] = [sides(before), sides(after)];
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((prop) => before[prop] !== after[prop])
    .map((prop) => ({
      label: `${prefix}${prop}`,
      before: before[prop] ?? DEFAULT,
      after: after[prop] ?? DEFAULT,
      hover: hovered.some((h) => touches(prop, h)),
    }));
}

/** 이웃이 없어지거나 아직 그려지지 않았으면 다른 상대까지 잰 값이라 견주지 않는다. 이웃의 글자는 바뀔 수 있어 태그만 본다 */
const kindOf = (to: string) => to.split(/[\s>]/)[0];

export function compareStyle(
  saved: SavedStyle,
  now: MeasuredStyle,
): StyleComparison {
  const { style: a } = saved;
  const { style: b } = now;
  const changes: StyleChange[] = [];
  // 글자 폭 반올림처럼 1px 이 안 되는 차이는 바뀐 것으로 보지 않는다
  if (Math.abs(a.width - b.width) >= 1 || Math.abs(a.height - b.height) >= 1) {
    changes.push({
      label: '크기',
      before: `${a.width}×${a.height}`,
      after: `${b.width}×${b.height}`,
      hover: false,
    });
  }
  for (const before of a.gaps ?? []) {
    const after = b.gaps?.find(
      (g) => g.side === before.side && kindOf(g.to) === kindOf(before.to),
    );
    if (after && Math.abs(before.px - after.px) >= 1) {
      changes.push({
        label: `${GAP_LABEL[before.side]} 간격`,
        before: `${before.px}px`,
        after: `${after.px}px`,
        hover: false,
      });
    }
  }
  changes.push(...changed(a.css, b.css, now.hover.own));
  if (a.parent && b.parent)
    changes.push(
      ...changed(a.parent.css, b.parent.css, now.hover.parent, '부모 '),
    );
  return {
    state: 'done',
    changes,
    width:
      saved.viewportWidth === now.viewportWidth
        ? undefined
        : { before: saved.viewportWidth, after: now.viewportWidth },
  };
}

/** 고른 요소가 여럿이면 어느 요소의 값인지 번호를 붙여 한 목록으로 모은다. now 는 saved 와 같은 순서이고, 찾지 못했으면 null */
export function compareStyles(
  saved: SavedElement[],
  now: (MeasuredStyle | null)[],
): StyleComparison {
  const changes: StyleChange[] = [];
  const missing: number[] = [];
  let width: { before: number; after: number } | undefined;
  saved.forEach((element, i) => {
    const measured = now[i];
    const result = measured && compareStyle(element, measured);
    if (result?.state !== 'done') {
      missing.push(element.num);
      return;
    }
    width ??= result.width;
    changes.push(
      ...result.changes.map((c) =>
        saved.length > 1
          ? { ...c, label: `요소 ${element.num} ${c.label}` }
          : c,
      ),
    );
  });
  if (missing.length === saved.length) return { state: 'missing' };
  return {
    state: 'done',
    changes,
    width,
    ...(missing.length ? { missing } : {}),
  };
}

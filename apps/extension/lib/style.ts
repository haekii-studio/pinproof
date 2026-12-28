import type { ElementStyle } from './types';

/**
 * 화면에 실제로 적용된 스타일을 뽑는다. 값은 브라우저가 계산한 그대로 두고, 기본값과 같은 것은 뺀다.
 * 담는 속성의 정본은 이 파일이다.
 */
type Read = (prop: string) => string;

/** 뒤의 값이면 기본값이라 뺀다 */
const FLOW: [string, ...string[]][] = [
  ['flex-direction', 'row'],
  ['flex-wrap', 'nowrap'],
  ['grid-template-columns', 'none'],
  ['justify-content', 'normal'],
  ['align-items', 'normal'],
  ['gap', 'normal', '0px', 'normal normal'],
];
const PADDING: [string, ...string[]] = ['padding', '0px'];
const LOOK: [string, ...string[]][] = [
  ['font-size'],
  ['font-weight'],
  ['line-height', 'normal'],
  ['color'],
  ['background-color', 'rgba(0, 0, 0, 0)', 'transparent'],
  ['border-radius', '0px'],
];
const SIDES = ['top', 'right', 'bottom', 'left'];
/** 칸이 많은 grid 처럼 긴 값은 자른다 */
const MAX_VALUE = 120;

function pick(read: Read, props: [string, ...string[]][]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [prop, ...defaults] of props) {
    const value = read(prop).trim();
    if (value && !defaults.includes(value)) out[prop] = value.length > MAX_VALUE ? `${value.slice(0, MAX_VALUE)}…` : value;
  }
  return out;
}

/** 네 변이 같으면 border 한 줄, 다르면 보이는 변만 */
function borders(read: Read): Record<string, string> {
  const visible = SIDES.map((side) => [`border-${side}`, read(`border-${side}`).trim()]).filter(
    ([prop, value]) => value && parseFloat(read(`${prop}-width`)) > 0,
  );
  const same = visible.length === SIDES.length && visible.every(([, value]) => value === visible[0][1]);
  return same ? { border: visible[0][1] } : Object.fromEntries(visible);
}

const layout = (read: Read) => ({ display: read('display'), ...pick(read, /flex|grid/.test(read('display')) ? FLOW : []) });

export function ownStyles(read: Read): Record<string, string> {
  return { ...layout(read), ...pick(read, [['margin', '0px'], PADDING, ...LOOK]), ...borders(read) };
}

/** 부모는 자식의 자리에 영향을 주는 값만 */
export function parentStyles(read: Read): Record<string, string> {
  return { ...layout(read), ...pick(read, [PADDING]) };
}

const reader = (el: Element): Read => {
  const css = getComputedStyle(el);
  return (prop) => css.getPropertyValue(prop);
};

const px = (n: number) => Math.round(n * 10) / 10;

export function elementStyle(el: Element): ElementStyle {
  const r = el.getBoundingClientRect();
  // display: contents 는 상자가 없어 자리를 정하지 않는다. 실제로 배치하는 조상을 찾는다
  let parent = el.parentElement;
  while (parent && getComputedStyle(parent).display === 'contents') parent = parent.parentElement;
  return {
    width: px(r.width),
    height: px(r.height),
    css: ownStyles(reader(el)),
    parent: parent ? { tag: parent.tagName.toLowerCase(), css: parentStyles(reader(parent)) } : undefined,
  };
}

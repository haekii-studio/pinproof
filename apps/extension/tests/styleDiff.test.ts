// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { appendResult, renderItem } from '../lib/markdown';
import { hoverProps } from '../lib/style';
import {
  compareStyle,
  compareStyles,
  MeasuredStyle,
  savedStylesOf,
} from '../lib/styleDiff';
import type { ElementStyle, Item } from '../lib/types';

const style: ElementStyle = {
  width: 140,
  height: 48.5,
  css: {
    display: 'block',
    padding: '12px 16px',
    color: 'rgb(0, 0, 0)',
    border: '1px solid rgb(1, 1, 1)',
  },
  parent: { tag: 'div', css: { display: 'flex', gap: '12px' } },
  gaps: [
    { side: 'top', px: 16, to: '<h2 "위 3px; 아래">' },
    { side: 'right', px: 12.5, to: '글자' },
    { side: 'left', px: 0, to: '부모' },
  ],
};
const item = (over: Partial<Item['evidence']> = {}): Item => ({
  id: 1,
  category: 'UI',
  status: '완료',
  created: '2026-12-28T10:00',
  app: 'http://localhost:3000',
  evidence: {
    uid: 'u',
    kind: 'element',
    url: 'http://localhost:3000/',
    route: '/',
    capturedAt: 1,
    viewportWidth: 1280,
    note: '간격',
    selector: '#a',
    tag: 'div',
    text: 'x',
    style,
    ...over,
  },
});
const now = (
  over: Partial<ElementStyle> = {},
  rest: Partial<MeasuredStyle> = {},
): MeasuredStyle => ({
  style: { ...style, ...over },
  viewportWidth: 1280,
  hover: { own: [], parent: [] },
  ...rest,
});
const saved = savedStylesOf(renderItem(item()))[0];
const changes = (m: MeasuredStyle) => {
  const r = compareStyle(saved, m);
  return r.state === 'done' ? r.changes : [];
};

describe('담을 때의 스타일 읽기', () => {
  it('md 에 쓴 값을 그대로 되읽는다', () => {
    expect(saved).toEqual({
      num: 1,
      selector: '#a',
      style,
      viewportWidth: 1280,
      tag: 'div',
    });
    expect(
      savedStylesOf(
        renderItem(item({ style: { ...style, parent: undefined } })),
      )[0].style.parent,
    ).toBeUndefined();
  });

  it('스타일이 없는 항목은 비어 있고, 처리 기록에 적힌 같은 모양의 줄은 읽지 않는다', () => {
    const old = renderItem(item({ style: undefined }));
    expect(savedStylesOf(old)).toEqual([]);
    expect(
      savedStylesOf(
        appendResult(
          old,
          '- 크기: 1×1px\n- 스타일: `display: block`\n- 화면 폭: 10px',
        ),
      ),
    ).toEqual([]);
  });
});

describe('함께 고른 요소의 비교', () => {
  const both = savedStylesOf(
    renderItem(
      item({
        others: [
          {
            selector: '#b',
            tag: 'p',
            text: 'y',
            html: '<p>- 크기: 1×1px</p>',
            style: { ...style, parent: undefined, gaps: undefined },
          },
        ],
      }),
    ),
  );

  it('요소마다 되읽고, 어느 요소가 달라졌는지 번호를 붙인다', () => {
    expect(
      both.map(({ num, selector, tag, viewportWidth }) => ({
        num,
        selector,
        tag,
        viewportWidth,
      })),
    ).toEqual([
      { num: 1, selector: '#a', tag: 'div', viewportWidth: 1280 },
      { num: 2, selector: '#b', tag: 'p', viewportWidth: 1280 },
    ]);
    const second = now({ css: { ...style.css, padding: '20px' } });
    expect(compareStyles(both, [now(), second])).toMatchObject({
      changes: [
        { label: '요소 2 padding', before: '12px 16px', after: '20px' },
      ],
    });
    expect(compareStyles([both[0]], [second])).toMatchObject({
      changes: [{ label: 'padding' }],
    });
  });

  it('일부만 없어졌으면 그 번호를, 모두 없어졌으면 찾지 못함으로', () => {
    expect(compareStyles(both, [now(), null])).toMatchObject({
      state: 'done',
      changes: [],
      missing: [2],
    });
    expect(compareStyles(both, [null, null])).toEqual({ state: 'missing' });
  });
});

describe('전후 비교', () => {
  it('달라진 값만, 부모 값은 따로 이름 붙인다', () => {
    expect(changes(now())).toEqual([]);
    const got = changes(
      now({
        css: { ...style.css, padding: '20px', 'border-radius': '4px' },
        parent: { tag: 'div', css: { display: 'flex', gap: '24px' } },
      }),
    );
    expect(got.map((c) => `${c.label} ${c.before} → ${c.after}`)).toEqual([
      'padding 12px 16px → 20px',
      'border-radius 기본값 → 4px',
      '부모 gap 12px → 24px',
    ]);
  });

  it('간격은 담을 때와 같은 상대까지 잰 변만 견주고, 간격이 없는 예전 항목은 건너뛴다', () => {
    const gaps: ElementStyle['gaps'] = [
      { side: 'top', px: 24, to: '<h2 "바뀐 제목">' },
      { side: 'right', px: 12.9, to: '글자' },
      { side: 'bottom', px: 5, to: '부모' },
    ];
    expect(
      changes(now({ gaps })).map((c) => `${c.label} ${c.before} → ${c.after}`),
    ).toEqual(['위 간격 16px → 24px']);
    expect(
      changes(now({ gaps: [{ side: 'top', px: 60, to: '부모' }] })),
    ).toEqual([]);
    const old = savedStylesOf(
      renderItem(item({ style: { ...style, gaps: undefined } })),
    )[0];
    expect(old.style.gaps).toBeUndefined();
    expect(compareStyle(old, now({ gaps }))).toMatchObject({ changes: [] });
  });

  it('1px 이 안 되는 크기 차이는 바뀐 것으로 보지 않는다', () => {
    expect(changes(now({ width: 140.6 }))).toEqual([]);
    expect(changes(now({ height: 60 }))[0]).toMatchObject({
      label: '크기',
      before: '140×48.5',
      after: '140×60',
    });
  });

  it('한 변의 테두리만 없어지면 그 변만 보인다', () => {
    const { border, ...css } = style.css;
    const got = changes(
      now({
        css: {
          ...css,
          'border-top': border,
          'border-left': border,
          'border-right': border,
        },
      }),
    );
    expect(got.map((c) => c.label)).toEqual(['border-bottom']);
  });

  it('화면 폭이 다르면 함께 알린다', () => {
    expect(compareStyle(saved, now({}, { viewportWidth: 900 }))).toEqual({
      state: 'done',
      changes: [],
      width: { before: 1280, after: 900 },
    });
  });

  it('마우스를 올리면 바뀌는 속성의 차이는 표시한다', () => {
    const got = changes(
      now(
        { css: { ...style.css, color: 'rgb(9, 9, 9)', padding: '1px' } },
        { hover: { own: ['color', 'border-top-left-radius'], parent: [] } },
      ),
    );
    expect(got.map((c) => [c.label, c.hover])).toEqual([
      ['padding', false],
      ['color', true],
    ]);
  });
});

describe('hoverProps', () => {
  it('이 요소에 걸리는 :hover 규칙의 속성만 모은다', () => {
    document.head.innerHTML = `<style>
      .btn:hover { color: red; } .row:hover .btn { padding: 1px; } .other:hover { margin: 1px; }
      .x\\:hover { border-radius: 1px; } .btn:not(:hover) { font-size: 9px; } @media all { .btn:hover { gap: 1px; } }
    </style>`;
    document.body.innerHTML =
      '<div class="row"><button class="btn x:hover">a</button></div>';
    const props = hoverProps(document.querySelector('button')!);
    expect(props).toContain('color');
    expect(props.some((p) => p.startsWith('padding'))).toBe(true);
    expect(props.some((p) => /^(margin|border|font)/.test(p))).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { ownStyles, parentStyles } from '../lib/style';

const base: Record<string, string> = {
  display: 'block',
  'flex-direction': 'row',
  'flex-wrap': 'nowrap',
  'grid-template-columns': 'none',
  'justify-content': 'normal',
  'align-items': 'normal',
  gap: 'normal',
  margin: '0px',
  padding: '0px',
  'font-size': '14px',
  'font-weight': '400',
  'line-height': '21px',
  color: 'rgb(0, 0, 0)',
  'background-color': 'rgba(0, 0, 0, 0)',
  'border-radius': '0px',
};
for (const side of ['top', 'right', 'bottom', 'left']) {
  base[`border-${side}`] = '0px none rgb(0, 0, 0)';
  base[`border-${side}-width`] = '0px';
}
const read =
  (over: Record<string, string> = {}) =>
  (prop: string) =>
    ({ ...base, ...over })[prop] ?? '';
const border = (side: string, value: string) => ({
  [`border-${side}`]: value,
  [`border-${side}-width`]: value.split(' ')[0],
});

describe('담는 스타일', () => {
  it('기본값과 같은 것은 빼고 글자 값은 남긴다', () => {
    expect(ownStyles(read())).toEqual({
      display: 'block',
      'font-size': '14px',
      'font-weight': '400',
      'line-height': '21px',
      color: 'rgb(0, 0, 0)',
    });
  });

  it('배치 값은 flex · grid 일 때만 담는다', () => {
    const over = { gap: '12px', 'align-items': 'center' };
    expect(parentStyles(read(over))).toEqual({ display: 'block' });
    expect(
      parentStyles(read({ ...over, display: 'inline-flex', padding: '8px' })),
    ).toEqual({
      display: 'inline-flex',
      'align-items': 'center',
      gap: '12px',
      padding: '8px',
    });
  });

  it('테두리는 네 변이 같으면 한 줄, 다르면 보이는 변만', () => {
    const line = '1px solid rgb(221, 221, 221)';
    const all = Object.assign(
      {},
      ...['top', 'right', 'bottom', 'left'].map((s) => border(s, line)),
    );
    expect(ownStyles(read(all))).toMatchObject({ border: line });
    const one = ownStyles(read(border('bottom', line)));
    expect(one['border-bottom']).toBe(line);
    expect(Object.keys(one).filter((k) => k.startsWith('border'))).toEqual([
      'border-bottom',
    ]);
  });

  it('긴 값은 자른다', () => {
    const css = parentStyles(
      read({ display: 'grid', 'grid-template-columns': '100px '.repeat(50) }),
    );
    expect(css['grid-template-columns'].length).toBe(121);
  });
});

import { describe, expect, it } from 'vitest';
import { gapsBetween, Rect } from '../lib/gaps';

const box = (
  left: number,
  top: number,
  width: number,
  height: number,
): Rect => ({ left, top, right: left + width, bottom: top + height });
const near = (name: string, rect: Rect) => ({ rect, to: () => name });
const read = (el: Rect, parent: Rect, others: ReturnType<typeof near>[] = []) =>
  gapsBetween(el, parent, others).map((g) => `${g.side} ${g.px} ${g.to}`);
const parent = box(0, 0, 400, 200);

describe('간격 재기', () => {
  it('이웃이 없으면 부모 안쪽까지', () => {
    expect(read(box(20, 10, 100, 50), parent)).toEqual([
      'top 10 부모',
      'right 280 부모',
      'bottom 140 부모',
      'left 20 부모',
    ]);
  });

  it('그 방향으로 가장 가까운 이웃까지, 나란하지 않은 이웃은 세지 않는다', () => {
    const others = [
      near('먼 것', box(300, 10, 50, 50)),
      near('가까운 것', box(136, 10, 50, 50)),
      near('아래 줄', box(130, 100, 50, 50)),
    ];
    expect(read(box(20, 10, 100, 50), parent, others)[1]).toBe(
      'right 16 가까운 것',
    );
    expect(read(box(20, 10, 100, 50), parent, others)[2]).toBe(
      'bottom 140 부모',
    );
  });

  it('붙어 있으면 0, 겹친 이웃은 건너뛰고 부모 밖으로 나간 변은 없다', () => {
    expect(
      read(box(0, 0, 100, 50), parent, [near('옆', box(100, 0, 50, 50))])[1],
    ).toBe('right 0 옆');
    expect(
      read(box(0, 0, 100, 50), parent, [near('겹침', box(80, 0, 50, 50))])[1],
    ).toBe('right 300 부모');
    expect(
      read(box(-10, 0, 100, 50), parent).some((g) => g.startsWith('left')),
    ).toBe(false);
  });

  it('선은 두 상자가 겹치는 구간의 가운데를 지난다', () => {
    const g = gapsBetween(box(0, 0, 100, 40), parent, [
      near('옆', box(120, 20, 50, 100)),
    ])[1];
    expect([g.from, g.until, g.cross]).toEqual([100, 120, 30]);
  });
});

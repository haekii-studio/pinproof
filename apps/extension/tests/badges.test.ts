import { describe, expect, it } from 'vitest';
import { badgeSpots } from '../lib/badges';

describe('번호표 자리', () => {
  it('요소 왼쪽 위 바깥에, 화면 위 끝이면 안쪽에 둔다', () => {
    expect(
      badgeSpots([
        { x: 40, y: 100 },
        { x: -5, y: 4 },
      ]),
    ).toEqual([
      { x: 40, y: 84 },
      { x: 0, y: 4 },
    ]);
  });

  it('모서리가 같은 요소끼리는 옆으로 비킨다', () => {
    const spots = badgeSpots([
      { x: 40, y: 100 },
      { x: 40, y: 100 },
      { x: 44, y: 98 },
    ]);
    const xs = spots.map((s) => s.x).sort((a, b) => a - b);
    expect(xs[1] - xs[0]).toBeGreaterThanOrEqual(16);
    expect(xs[2] - xs[1]).toBeGreaterThanOrEqual(16);
  });
});

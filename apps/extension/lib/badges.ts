import type { Rect } from './dom';

/** 번호표 한 변(px) */
export const BADGE = 16;

/**
 * 함께 고른 요소마다 번호표를 놓을 자리(왼쪽 위 바깥, 화면 위로 넘치면 안쪽).
 * 부모와 자식처럼 모서리가 같으면 옆으로 비켜 번호가 가려지지 않게 한다.
 */
export function badgeSpots(
  boxes: Pick<Rect, 'x' | 'y'>[],
): { x: number; y: number }[] {
  const spots: { x: number; y: number }[] = [];
  for (const b of boxes) {
    const spot = {
      x: Math.max(0, b.x),
      y: b.y >= BADGE ? b.y - BADGE : Math.max(0, b.y),
    };
    while (
      spots.some(
        (s) => Math.abs(s.x - spot.x) < BADGE && Math.abs(s.y - spot.y) < BADGE,
      )
    )
      spot.x += BADGE;
    spots.push(spot);
  }
  return spots;
}

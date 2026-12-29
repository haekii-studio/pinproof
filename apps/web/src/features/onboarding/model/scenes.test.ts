import { describe, expect, it } from 'vitest';
import {
  FILM_LENGTH,
  SCENES,
  STILLS,
  nearestStill,
  sceneProgress,
} from './scenes';

describe('소개 페이지 필름 시간표', () => {
  it('장면은 겹치거나 비지 않고 필름 안에서 이어진다', () => {
    SCENES.forEach((scene, i) => {
      expect(scene.from).toBeLessThan(scene.to);
      if (i > 0) expect(scene.from).toBe(SCENES[i - 1].to);
    });
    expect(SCENES[SCENES.length - 1].to).toBeLessThan(FILM_LENGTH);
  });

  it('단계 버튼은 자기 장면 안으로, 움직임 줄이기에서도 같은 컷으로 간다', () => {
    for (const scene of SCENES) {
      expect(scene.goTo).toBeGreaterThan(scene.from);
      expect(scene.goTo).toBeLessThan(scene.to);
      expect(nearestStill(scene.goTo)).toBe(scene.goTo);
    }
  });

  it('움직임 줄이기는 가장 가까운 완성 컷을 고른다', () => {
    expect(nearestStill(0.1)).toBe(0);
    expect(nearestStill(FILM_LENGTH)).toBe(STILLS[STILLS.length - 1]);
  });

  it('장면 진행률은 0 과 1 을 넘지 않는다', () => {
    expect(sceneProgress(SCENES[1], 0)).toBe(0);
    expect(sceneProgress(SCENES[1], FILM_LENGTH)).toBe(1);
  });
});

// 소개 페이지 필름의 시간표. 단위는 "장면 눈금"이고, 스크롤 전체가 0 ~ FILM_LENGTH 에 대응한다.

export const FILM_LENGTH = 5.9;

export interface FilmScene {
  label: string;
  from: number;
  to: number;
  /** 단계 버튼을 누르면 갈 자리. 그 장면의 완성된 모습이 보이는 눈금 */
  goTo: number;
}

export const SCENES: FilmScene[] = [
  { label: '담기', from: 0.42, to: 1.8, goTo: 0.78 },
  { label: '넘기기', from: 1.8, to: 3.3, goTo: 2.62 },
  { label: '검수', from: 3.3, to: 4.3, goTo: 4.2 },
  { label: '보관', from: 4.3, to: 5, goTo: 4.95 },
];

/** 움직임 줄이기에서 보여 줄 완성 컷. 사이의 움직임은 건너뛴다 */
export const STILLS = [0, 0.78, 2.62, 3.21, 4.2, 4.95];

export const clamp = (value: number, min = 0, max = 1) =>
  Math.min(max, Math.max(min, value));

export const mix = (from: number, to: number, k: number) =>
  from + (to - from) * k;

export const nearestStill = (at: number) =>
  STILLS.reduce((best, still) =>
    Math.abs(still - at) < Math.abs(best - at) ? still : best,
  );

/** 장면 안에서 얼마나 왔는지(0 ~ 1) */
export const sceneProgress = (scene: FilmScene, at: number) =>
  clamp((at - scene.from) / (scene.to - scene.from));

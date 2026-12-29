/** 페이지 위 오버레이에 쓰는 인라인 SVG. 색은 currentColor 나 style.ts 의 클래스로 정한다 */

import { LOGO_PATH, LOGO_VIEW_BOX } from '@pinproof/shared';

const svg = (body: string, size = 14, box = '0 0 16 16') =>
  `<svg width="${size}" height="${size}" viewBox="${box}" aria-hidden="true">${body}</svg>`;

const line =
  'fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"';

/** 익스텐션 아이콘과 같은 여우 꼬리 핀. 잉크 단색(currentColor), 모드 중에는 숨쉰다 */
export const PIN_LOGO = svg(
  `<path fill="currentColor" fill-rule="evenodd" d="${LOGO_PATH}"/>`,
  22,
  LOGO_VIEW_BOX,
);

export const ICON = {
  element: svg(
    `<rect x="2" y="2" width="9" height="9" rx="1.5" ${line}/><path d="M8.6 8.6l5 1.8-2.2 1-1 2.2z" fill="currentColor"/>`,
  ),
  text: svg(`<path d="M3 3.5h10M8 3.5V13M6 13h4" ${line}/>`),
  region: svg(
    `<rect x="2.5" y="2.5" width="11" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.4 2"/>`,
  ),
  eye: svg(
    `<path d="M1.8 8s2.3-4.3 6.2-4.3S14.2 8 14.2 8s-2.3 4.3-6.2 4.3S1.8 8 1.8 8z" ${line}/><circle cx="8" cy="8" r="1.8" ${line}/>`,
  ),
  eyeOff: svg(
    `<path d="M1.8 8s2.3-4.3 6.2-4.3S14.2 8 14.2 8s-2.3 4.3-6.2 4.3S1.8 8 1.8 8z" ${line}/><circle cx="8" cy="8" r="1.8" ${line}/><path d="M3 13L13 3" ${line}/>`,
  ),
  pause: svg(`<path d="M5.5 3.5v9M10.5 3.5v9" ${line}/>`),
  play: svg(`<path d="M5 3.2v9.6L12.5 8z" ${line}/>`),
  grip:
    '<svg width="8" height="14" viewBox="0 0 8 14" fill="currentColor" aria-hidden="true">' +
    '<circle cx="2" cy="2" r="1.2"/><circle cx="6" cy="2" r="1.2"/><circle cx="2" cy="7" r="1.2"/><circle cx="6" cy="7" r="1.2"/><circle cx="2" cy="12" r="1.2"/><circle cx="6" cy="12" r="1.2"/></svg>',
  monitor: svg(
    `<rect x="2" y="3" width="12" height="8" rx="1.3" ${line}/><path d="M6 13.5h4M8 11v2.5" ${line}/>`,
  ),
  trash: svg(
    `<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" ${line}/>`,
  ),
};

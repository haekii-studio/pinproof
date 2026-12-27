import { LOGO_LARGE_BODY, LOGO_LARGE_TIP } from '@pinproof/shared';

/** 여우 꼬리 핀. 바늘 끝을 아래 가운데(32, 95)에 맞춰 세운다 */
export function PushPin() {
  return (
    <svg viewBox="0 0 64 96" aria-hidden="true">
      <g transform="translate(32 95) rotate(-26) scale(1.36) translate(-8.87 -62)">
        <path
          d={LOGO_LARGE_BODY}
          fill="var(--ink)"
          stroke="var(--paper)"
          strokeWidth="2"
          strokeLinejoin="round"
          paintOrder="stroke"
        />
        <path d={LOGO_LARGE_TIP} fill="var(--paper)" />
      </g>
    </svg>
  );
}

export function PushPin() {
  return (
    <svg viewBox="0 0 64 96" aria-hidden="true">
      <path d="M30.6 56h2.8L32 95z" fill="var(--ink)" stroke="var(--paper)" />
      <path
        d="M20 17c2 12 1 20-8 31 0 6 9 11 20 11s20-5 20-11c-9-11-10-19-8-31z"
        fill="var(--ink)"
        stroke="var(--paper)"
        strokeWidth="1.5"
      />
      <path
        d="M24 21c1.5 12 .5 20-6 29 2 2 4 3 7 4 3-10 4-20 3-32z"
        fill="var(--paper)"
        opacity=".34"
      />
      <ellipse
        cx="32"
        cy="13"
        rx="19"
        ry="9.5"
        fill="var(--ink)"
        stroke="var(--paper)"
        strokeWidth="1.5"
      />
      <ellipse cx="29" cy="11" rx="11" ry="4.5" fill="var(--paper)" opacity=".26" />
    </svg>
  );
}

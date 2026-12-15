import { useId } from 'react';

export function LogoMark({ size = 32 }: { size?: number }) {
  const id = useId().replace(/:/g, '');

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label="CodeXpandz"
    >
      <defs>
        <linearGradient id={`cx-grad-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7c5cff" />
          <stop offset="0.55" stopColor="#4f8cff" />
          <stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill={`url(#cx-grad-${id})`} />
      <path
        d="M16 16l16 16M32 16L16 32"
        stroke="#ffffff"
        strokeWidth="4.2"
        strokeLinecap="round"
        opacity="0.94"
      />
    </svg>
  );
}

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <span className="brand-lockup">
      <LogoMark size={size} />
      <span className="brand-text">
        Code<span>Xpandz</span>
      </span>
    </span>
  );
}

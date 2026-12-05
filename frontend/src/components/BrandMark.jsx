import { useId } from 'react';

// The DriveWise mark: a road running toward the horizon, with a spark at the
// vanishing point for the coach guiding the way. public/favicon.svg holds the
// same artwork.
export default function BrandMark({ className = '', title }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const badge = `${id}-badge`;
  const road = `${id}-road`;
  const clip = `${id}-clip`;

  return (
    <svg
      className={`brand-logo ${className}`.trim()}
      viewBox="0 0 32 32"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <defs>
        <linearGradient id={badge} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2b3338" />
          <stop offset="1" stopColor="#181d21" />
        </linearGradient>
        <linearGradient id={road} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#b98a50" />
          <stop offset="1" stopColor="#ecc68c" />
        </linearGradient>
        <clipPath id={clip}>
          <rect x="0.5" y="0.5" width="31" height="31" rx="8.5" />
        </clipPath>
      </defs>
      <rect x="0.5" y="0.5" width="31" height="31" rx="8.5" fill={`url(#${badge})`} />
      <g clipPath={`url(#${clip})`}>
        <path d="M5.6 33 14.8 12.2 17.2 12.2 26.4 33Z" fill="#c49a63" fillOpacity="0.16" />
        <path
          d="M5.6 33 14.8 12.2M26.4 33 17.2 12.2"
          fill="none"
          stroke={`url(#${road})`}
          strokeWidth="2.3"
          strokeLinecap="round"
        />
        <g fill="none" stroke="#f3eadb" strokeLinecap="round">
          <path d="M16 33v-5.6" strokeWidth="2.1" />
          <path d="M16 23.6v-3" strokeWidth="1.7" />
          <path d="M16 17.4v-1.6" strokeWidth="1.3" />
          <path d="M16 13.8v-.6" strokeWidth="1" />
        </g>
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="31"
        height="31"
        rx="8.5"
        fill="none"
        stroke="#c49a63"
        strokeOpacity="0.38"
      />
      <path
        d="M16 4.4c.36 2.1.9 2.64 3 3-2.1.36-2.64.9-3 3-.36-2.1-.9-2.64-3-3 2.1-.36 2.64-.9 3-3z"
        fill="#f0cf98"
      />
    </svg>
  );
}

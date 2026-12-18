/**
 * Subtle geometric winter horizon & relief route illustration (no snowflake clutter).
 */
export function WinterIllustration({ className = 'winter-illustration-svg' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 360 220"
      className={className}
      role="img"
      aria-label="Winter relief route connecting donation depot and shelter"
    >
      <defs>
        <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#DCEBFA" />
          <stop offset="100%" stopColor="#F3F7FC" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="360" height="220" rx="14" fill="url(#skyGrad)" />

      {/* Distant layered winter ridges */}
      <path d="M0 155 Q70 105 155 142 T360 132 L360 220 L0 220 Z" fill="#C6DCF3" opacity="0.7" />
      <path d="M0 172 Q115 128 220 165 T360 155 L360 220 L0 220 Z" fill="#FFFFFF" opacity="0.92" />

      {/* Delivery route arc */}
      <path
        d="M78 150 Q180 78 282 142"
        fill="none"
        stroke="#0F766E"
        strokeWidth="3"
        strokeDasharray="6 5"
      />

      {/* Depot marker (left) */}
      <g transform="translate(56, 126)">
        <rect x="0" y="10" width="44" height="30" rx="5" fill="#232F3E" />
        <polygon points="-4,12 22,-4 48,12" fill="#0F766E" />
        <rect x="16" y="22" width="12" height="18" rx="2" fill="#DCEBFA" />
      </g>

      {/* Moving relief vehicle along arc */}
      <g transform="translate(166, 94)">
        <circle cx="14" cy="14" r="16" fill="#FFFFFF" stroke="#DCEBFA" strokeWidth="2" />
        <rect x="6" y="10" width="12" height="9" rx="2" fill="#FF9900" />
        <rect x="18" y="12" width="6" height="7" rx="1.5" fill="#232F3E" />
        <circle cx="10" cy="20" r="2" fill="#232F3E" />
        <circle cx="20" cy="20" r="2" fill="#232F3E" />
      </g>

      {/* Warm shelter cabin (right) */}
      <g transform="translate(260, 120)">
        <rect x="0" y="14" width="46" height="32" rx="5" fill="#232F3E" />
        <polygon points="-5,16 23,-4 51,16" fill="#FF9900" />
        <rect x="10" y="22" width="10" height="10" rx="2" fill="#FF9900" />
        <rect x="26" y="25" width="11" height="21" rx="2" fill="#DCEBFA" />
      </g>
    </svg>
  );
}

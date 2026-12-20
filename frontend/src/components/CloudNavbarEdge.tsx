interface CloudNavbarEdgeProps {
  /** 'dark' floats cool slate-white winter fog over the evergreen sky; 'light' uses soft pearl-mist over warm linen. */
  variant?: 'dark' | 'light';
  /** Enables slow organic cloud drift. */
  animated?: boolean;
}

/**
 * Compact, volumetric winter cloud/smog canopy using asymmetric Gaussian-blurred SVG puffs
 * (no strokes, no uniform repeating waves, no straight bottom border).
 */
export function CloudNavbarEdge({
  variant = 'dark',
  animated = true,
}: CloudNavbarEdgeProps) {
  const isDark = variant === 'dark';
  const filterId = isDark ? 'fogBlurDark' : 'fogBlurLight';
  const gradId = isDark ? 'fogTopDark' : 'fogTopLight';

  return (
    <div
      className={`cloud-navbar-edge ${animated ? 'cloud-navbar-edge-animated' : ''}`}
      aria-hidden="true"
    >
      {/* Subtle seamless cloudy top wash so navbar text is always crisp */}
      <svg
        viewBox="0 0 1440 100"
        preserveAspectRatio="none"
        className="cloud-edge-svg"
        focusable="false"
      >
        <defs>
          <filter id={filterId} x="-15%" y="-30%" width="130%" height="180%">
            <feGaussianBlur stdDeviation="11" />
          </filter>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            {isDark ? (
              <>
                <stop offset="0%" stopColor="#14322d" stopOpacity="0.95" />
                <stop offset="48%" stopColor="#264f48" stopOpacity="0.72" />
                <stop offset="100%" stopColor="#264f48" stopOpacity="0" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#b9c8c2" stopOpacity="0.96" />
                <stop offset="46%" stopColor="#cedad5" stopOpacity="0.78" />
                <stop offset="82%" stopColor="#e2eae6" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#f5f6f3" stopOpacity="0" />
              </>
            )}
          </linearGradient>
        </defs>

        {/* Soft feathered base wash — fades invisibly to zero */}
        <rect x="0" y="0" width="1440" height="84" fill={`url(#${gradId})`} />

        {/* Back drifting asymmetric cloud/smog puffs */}
        <g
          className="cloud-puff-group-back"
          filter={`url(#${filterId})`}
          fill={isDark ? '#8eb0a6' : '#859c94'}
          opacity={isDark ? 0.34 : 0.52}
        >
          <ellipse cx="95" cy="18" rx="185" ry="44" />
          <ellipse cx="380" cy="10" rx="220" ry="38" />
          <ellipse cx="690" cy="22" rx="195" ry="46" />
          <ellipse cx="1010" cy="8" rx="240" ry="40" />
          <ellipse cx="1320" cy="20" rx="210" ry="45" />
        </g>

        {/* Front soft pearl-cloud wisps with varied depth & organic spacing */}
        <g
          className="cloud-puff-group-front"
          filter={`url(#${filterId})`}
          fill={isDark ? '#d9e8e3' : '#dde7e3'}
          opacity={isDark ? 0.2 : 0.72}
        >
          <ellipse cx="40" cy="14" rx="120" ry="32" />
          <ellipse cx="260" cy="20" rx="150" ry="34" />
          <ellipse cx="535" cy="8" rx="170" ry="30" />
          <ellipse cx="835" cy="18" rx="145" ry="35" />
          <ellipse cx="1145" cy="12" rx="185" ry="32" />
          <ellipse cx="1410" cy="16" rx="135" ry="34" />
        </g>
      </svg>
    </div>
  );
}

interface WinterHorizonProps {
  /** Color of the surface immediately below the snowdrift (defaults to warm linen #F5F6F3). */
  bottomColor?: string;
}

/**
 * Multi-layered evergreen pine ridge, distant glowing shelter lights, subtle delivery arc,
 * and smooth curved snowdrifts that transition the dark forest hero into warm linen paper.
 */
export function WinterHorizon({ bottomColor = '#F5F6F3' }: WinterHorizonProps) {
  return (
    <div className="winter-horizon" aria-hidden="true">
      <svg
        viewBox="0 0 1440 164"
        preserveAspectRatio="none"
        className="winter-horizon-svg"
        focusable="false"
      >
        <defs>
          <linearGradient id="mistRidge" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1e4e46" stopOpacity="0.62" />
            <stop offset="100%" stopColor="#13342f" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id="snowFrostBack" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#dce7e2" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#eef2ee" stopOpacity="0.9" />
          </linearGradient>
        </defs>

        {/* Distant rolling hills */}
        <path
          d="M0 98 C210 56, 360 112, 620 82 C880 52, 1080 106, 1290 74 C1360 64, 1410 68, 1440 76 L1440 164 L0 164 Z"
          fill="url(#mistRidge)"
        />

        {/* Delicate dashed winter delivery arc across the valley from left hub to right shelter */}
        <path
          d="M170 112 Q 720 12, 1270 108"
          fill="none"
          stroke="rgba(217, 149, 81, 0.52)"
          strokeWidth="1.6"
          strokeDasharray="6 7"
          strokeLinecap="round"
        />
        {/* Hub marker glow */}
        <circle cx="170" cy="112" r="5" fill="#d99551" opacity="0.28" />
        <circle cx="170" cy="112" r="2.6" fill="#f6d5b0" />
        {/* Shelter marker glow */}
        <circle cx="1270" cy="108" r="6" fill="#d99551" opacity="0.3" />
        <circle cx="1270" cy="108" r="2.8" fill="#f6d5b0" />

        {/* Left pine silhouette cluster */}
        <g fill="#0e2925">
          <polygon points="48,128 62,78 76,128" />
          <polygon points="74,132 94,64 114,132" />
          <polygon points="104,130 118,86 132,130" />
          <polygon points="136,134 150,96 164,134" />
          <polygon points="212,134 226,90 240,134" />
          <polygon points="234,138 248,104 262,138" />
        </g>

        {/* Tiny cozy shelter cabin silhouette (left ridge) with warm window light */}
        <g>
          <polygon points="168,122 186,108 204,122" fill="#0d2521" />
          <rect x="172" y="121" width="28" height="14" fill="#0e2925" />
          <rect x="178" y="125" width="5" height="5" rx="1" fill="#f4b96c" />
          <rect x="189" y="125" width="5" height="5" rx="1" fill="#f4b96c" />
        </g>

        {/* Right pine silhouette cluster */}
        <g fill="#0e2925">
          <polygon points="1178,132 1192,88 1206,132" />
          <polygon points="1202,136 1218,74 1234,136" />
          <polygon points="1296,130 1312,82 1328,130" />
          <polygon points="1322,136 1344,62 1366,136" />
          <polygon points="1360,134 1378,86 1396,134" />
          <polygon points="1392,138 1408,98 1424,138" />
        </g>

        {/* Tiny cozy shelter cabin silhouette (right ridge) with warm window light */}
        <g>
          <polygon points="1244,122 1264,106 1284,122" fill="#0d2521" />
          <rect x="1249" y="121" width="30" height="14" fill="#0e2925" />
          <rect x="1255" y="125" width="5" height="5" rx="1" fill="#f4b96c" />
          <rect x="1267" y="125" width="5" height="5" rx="1" fill="#f4b96c" />
        </g>

        {/* Mid frost mist wave */}
        <path
          d="M0 124 C180 96, 380 144, 620 118 C860 92, 1080 138, 1290 114 C1365 106, 1410 112, 1440 120 L1440 164 L0 164 Z"
          fill="url(#snowFrostBack)"
        />

        {/* Soft highlight snow crest */}
        <path
          d="M0 138 C220 112, 430 154, 710 132 C980 110, 1210 148, 1440 126 L1440 164 L0 164 Z"
          fill="#fbfcf9"
        />

        {/* Foreground warm-linen snowdrift seamlessly joining page background */}
        <path
          d="M0 146 C260 126, 480 160, 760 140 C1020 122, 1240 154, 1440 136 L1440 164 L0 164 Z"
          fill={bottomColor}
        />
      </svg>
    </div>
  );
}

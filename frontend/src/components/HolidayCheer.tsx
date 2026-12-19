import { useEffect, useState, type CSSProperties } from 'react';
import Snowfall from 'react-snowfall';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface SnowLayerProps {
  enabled: boolean;
  blizzard: boolean;
}

export function SnowLayer({ enabled, blizzard }: SnowLayerProps) {
  const [reduced, setReduced] = useState(prefersReducedMotion);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  if (!enabled || reduced) {
    return null;
  }

  return (
    <div className="snowfall-layer" aria-hidden="true">
      <Snowfall
        color="#a9c8e6"
        snowflakeCount={blizzard ? 150 : 48}
        radius={[0.8, 3.0]}
        speed={[0.45, 1.35]}
        wind={[-0.35, 0.85]}
        style={{
          position: 'fixed',
          inset: 0,
          width: '100vw',
          height: '100vh',
          pointerEvents: 'none',
        }}
      />
    </div>
  );
}

export type FestiveKind = 'cap' | 'gift';
export type FestiveSlot = 'left' | 'center' | 'right';

const GIFT_PALETTES = [
  { box: '#c81e1e', shade: '#991b1b', ribbon: '#ffd166' },
  { box: '#0f766e', shade: '#115e59', ribbon: '#ff9900' },
  { box: '#1e3a5f', shade: '#132338', ribbon: '#ffd166' },
] as const;

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

interface FestivePeekProps {
  kind?: FestiveKind | 'auto';
  slot?: FestiveSlot | 'auto';
  seed?: string;
  compact?: boolean;
}

export function FestivePeek({
  kind = 'auto',
  slot = 'auto',
  seed = 'blanket-run',
  compact = false,
}: FestivePeekProps) {
  const hash = hashString(seed);
  const resolvedKind: FestiveKind = kind === 'auto' ? (hash % 2 === 0 ? 'cap' : 'gift') : kind;
  const slots: FestiveSlot[] = ['left', 'center', 'right'];
  const resolvedSlot: FestiveSlot = slot === 'auto' ? slots[(hash >>> 3) % slots.length] : slot;
  const palette = GIFT_PALETTES[(hash >>> 6) % GIFT_PALETTES.length] ?? GIFT_PALETTES[0];
  const restTilt = ((hash % 15) - 7) * 1.2;
  const popTilt = restTilt >= 0 ? restTilt + 5 : restTilt - 5;

  const style = {
    '--peek-tilt': `${restTilt.toFixed(1)}deg`,
    '--pop-tilt': `${popTilt.toFixed(1)}deg`,
  } as CSSProperties;

  return (
    <span
      className={`festive-peek festive-slot-${resolvedSlot} ${compact ? 'festive-peek-compact' : ''}`}
      style={style}
      aria-hidden="true"
    >
      {resolvedKind === 'cap' ? (
        <svg viewBox="0 0 64 52" width={compact ? 34 : 44} height={compact ? 28 : 36}>
          {/* Crimson Santa cap body */}
          <path
            d="M12 38 C14 17 28 7 43 11 C50 13 54 19 55 26 C49 23 44 21 39 22 C43 26 47 32 48 38 Z"
            fill="#c81e1e"
            stroke="#132338"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          {/* Subtle shading fold */}
          <path
            d="M20 35 C22 22 30 15 41 16"
            fill="none"
            stroke="#991b1b"
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.55"
          />
          {/* Fluffy white cuff */}
          <rect
            x="9"
            y="35"
            width="42"
            height="11"
            rx="5.5"
            fill="#ffffff"
            stroke="#132338"
            strokeWidth="2.2"
          />
          {/* Pom-pom */}
          <circle
            cx="54"
            cy="26"
            r="6.2"
            fill="#ffffff"
            stroke="#132338"
            strokeWidth="2.2"
          />
        </svg>
      ) : (
        <svg viewBox="0 0 56 54" width={compact ? 30 : 40} height={compact ? 29 : 38}>
          {/* Bow loops */}
          <path
            d="M28 16 C21 7 12 9 15 16 C17 19 23 18 28 17 Z"
            fill={palette.ribbon}
            stroke="#132338"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M28 16 C35 7 44 9 41 16 C39 19 33 18 28 17 Z"
            fill={palette.ribbon}
            stroke="#132338"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {/* Gift lid */}
          <rect
            x="8"
            y="16"
            width="40"
            height="9"
            rx="3"
            fill={palette.box}
            stroke="#132338"
            strokeWidth="2.2"
          />
          {/* Gift box base */}
          <rect
            x="11"
            y="25"
            width="34"
            height="23"
            rx="3.5"
            fill={palette.box}
            stroke="#132338"
            strokeWidth="2.2"
          />
          <rect x="11" y="25" width="34" height="4" fill={palette.shade} opacity="0.35" />
          {/* Vertical & horizontal ribbon */}
          <rect
            x="24.5"
            y="16"
            width="7"
            height="32"
            fill={palette.ribbon}
            stroke="#132338"
            strokeWidth="1.8"
          />
          <rect
            x="11"
            y="33"
            width="34"
            height="5.5"
            fill={palette.ribbon}
            stroke="#132338"
            strokeWidth="1.6"
          />
          <circle cx="28" cy="16.5" r="3" fill={palette.ribbon} stroke="#132338" strokeWidth="1.8" />
        </svg>
      )}
    </span>
  );
}

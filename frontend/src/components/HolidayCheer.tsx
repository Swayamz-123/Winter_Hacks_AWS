import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import Snowfall from 'react-snowfall';

interface SnowContextValue {
  snowEnabled: boolean;
  blizzard: boolean;
  toggleSnow: () => void;
  triggerBlizzard: (durationMs?: number) => void;
}

const SnowContext = createContext<SnowContextValue>({
  snowEnabled: true,
  blizzard: false,
  toggleSnow: () => {},
  triggerBlizzard: () => {},
});

export function SnowProvider({ children }: { children: ReactNode }) {
  const [snowEnabled, setSnowEnabled] = useState(true);
  const [blizzard, setBlizzard] = useState(false);
  const timerRef = useRef<number | null>(null);

  const toggleSnow = useCallback(() => setSnowEnabled((prev) => !prev), []);

  const triggerBlizzard = useCallback((durationMs = 5500) => {
    setSnowEnabled(true);
    setBlizzard(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setBlizzard(false);
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <SnowContext.Provider value={{ snowEnabled, blizzard, toggleSnow, triggerBlizzard }}>
      {children}
    </SnowContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSnow(): SnowContextValue {
  return useContext(SnowContext);
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface SnowLayerProps {
  enabled?: boolean;
  /** 'dark' renders crisp white flakes inside dark evergreen sections; 'light' renders subtle frost-sage flakes on warm linen paper. */
  variant?: 'dark' | 'light';
  /** 'fixed' spans the viewport; 'absolute' fills the nearest positioned container. */
  positioning?: 'fixed' | 'absolute';
  count?: number;
}

export function SnowLayer({
  enabled,
  variant = 'light',
  positioning = 'fixed',
  count,
}: SnowLayerProps) {
  const { snowEnabled, blizzard } = useSnow();
  const isEnabled = enabled ?? snowEnabled;
  const [reduced, setReduced] = useState(prefersReducedMotion);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  if (!isEnabled || reduced) {
    return null;
  }

  const isDark = variant === 'dark';
  const baseCount = count ?? (isDark ? 72 : 42);
  const snowflakeCount = blizzard ? Math.round(baseCount * 2.4) : baseCount;
  const color = isDark ? 'rgba(244, 248, 245, 0.84)' : 'rgba(122, 156, 145, 0.48)';

  return (
    <div
      className={positioning === 'fixed' ? 'snowfall-layer-fixed' : 'snowfall-layer-abs'}
      aria-hidden="true"
    >
      <Snowfall
        color={color}
        snowflakeCount={snowflakeCount}
        radius={isDark ? [0.9, 3.0] : [0.9, 2.5]}
        speed={blizzard ? [1.2, 2.8] : isDark ? [0.45, 1.3] : [0.35, 1.0]}
        wind={blizzard ? [-0.8, 1.8] : [-0.35, 0.7]}
        style={{
          position: positioning,
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        }}
      />
    </div>
  );
}

export type FestiveKind = 'cap' | 'gift';
export type FestiveSlot = 'left' | 'center' | 'right';

const GIFT_PALETTES = [
  { box: '#173D37', shade: '#0F2B26', ribbon: '#D99551' },
  { box: '#B8333A', shade: '#8A2228', ribbon: '#F4CE8B' },
  { box: '#34796C', shade: '#24584E', ribbon: '#F4CE8B' },
  { box: '#D99551', shade: '#B87634', ribbon: '#173D37' },
] as const;

const CAP_PALETTES = [
  { body: '#B8333A', shade: '#8A2228' },
  { body: '#173D37', shade: '#0F2B26' },
  { body: '#34796C', shade: '#24584E' },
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
  const giftPalette = GIFT_PALETTES[(hash >>> 6) % GIFT_PALETTES.length] ?? GIFT_PALETTES[0];
  const capPalette = CAP_PALETTES[(hash >>> 8) % CAP_PALETTES.length] ?? CAP_PALETTES[0];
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
          <path
            d="M12 38 C14 17 28 7 43 11 C50 13 54 19 55 26 C49 23 44 21 39 22 C43 26 47 32 48 38 Z"
            fill={capPalette.body}
            stroke="#102B27"
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          <path
            d="M20 35 C22 22 30 15 41 16"
            fill="none"
            stroke={capPalette.shade}
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.55"
          />
          <rect
            x="9"
            y="35"
            width="42"
            height="11"
            rx="5.5"
            fill="#F5F6F3"
            stroke="#102B27"
            strokeWidth="2.1"
          />
          <circle
            cx="54"
            cy="26"
            r="6.2"
            fill="#F5F6F3"
            stroke="#102B27"
            strokeWidth="2.1"
          />
        </svg>
      ) : (
        <svg viewBox="0 0 56 54" width={compact ? 30 : 40} height={compact ? 29 : 38}>
          <path
            d="M28 16 C21 7 12 9 15 16 C17 19 23 18 28 17 Z"
            fill={giftPalette.ribbon}
            stroke="#102B27"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M28 16 C35 7 44 9 41 16 C39 19 33 18 28 17 Z"
            fill={giftPalette.ribbon}
            stroke="#102B27"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <rect
            x="8"
            y="16"
            width="40"
            height="9"
            rx="3"
            fill={giftPalette.box}
            stroke="#102B27"
            strokeWidth="2.1"
          />
          <rect
            x="11"
            y="25"
            width="34"
            height="23"
            rx="3.5"
            fill={giftPalette.box}
            stroke="#102B27"
            strokeWidth="2.1"
          />
          <rect x="11" y="25" width="34" height="4" fill={giftPalette.shade} opacity="0.38" />
          <rect
            x="24.5"
            y="16"
            width="7"
            height="32"
            fill={giftPalette.ribbon}
            stroke="#102B27"
            strokeWidth="1.7"
          />
          <rect
            x="11"
            y="33"
            width="34"
            height="5.5"
            fill={giftPalette.ribbon}
            stroke="#102B27"
            strokeWidth="1.5"
          />
          <circle
            cx="28"
            cy="16.5"
            r="3"
            fill={giftPalette.ribbon}
            stroke="#102B27"
            strokeWidth="1.7"
          />
        </svg>
      )}
    </span>
  );
}

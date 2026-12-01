/**
 * Midnight.tsx — the two hand-drawn props of the candlelit study.
 *
 * Candle: the header's light source (self-made SVG, no third-party art).
 * MidnightClock: the release scrubber as a clock. The newest release is
 * midnight; each earlier release is an hour before it, so dragging the
 * scrubber forward literally runs the manual towards midnight.
 * Both are decorative (aria-hidden); the scrubber itself carries the state.
 */

/** "11:00 pm" for the release at `index`, midnight for the last one. */
export function clockTime(index: number, count: number): string {
  const hoursBeforeMidnight = Math.max(0, count - 1 - index);
  if (hoursBeforeMidnight === 0) return 'midnight';
  return `${12 - hoursBeforeMidnight}:00 pm`;
}

export function MidnightClock({ index, count }: { index: number; count: number }) {
  const hoursBeforeMidnight = Math.max(0, count - 1 - index);
  const hourAngle = -30 * hoursBeforeMidnight; // 12 o'clock = 0°
  const ticks = Array.from({ length: 12 }, (_, i) => i * 30);

  return (
    <svg className="clock" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <circle className="clock-face" cx="32" cy="32" r="29" />
      {ticks.map((a) => (
        <line
          key={a}
          className={a === 0 ? 'clock-tick clock-noon' : 'clock-tick'}
          x1="32" y1="6" x2="32" y2={a === 0 ? 12 : 9}
          transform={`rotate(${a} 32 32)`}
        />
      ))}
      <line
        className="clock-hand-short clock-hand"
        x1="32" y1="32" x2="32" y2="17"
        style={{ transform: `rotate(${hourAngle}deg)` }}
      />
      <line className="clock-hand" x1="32" y1="32" x2="32" y2="9" />
      <circle className="clock-pin" cx="32" cy="32" r="3" />
    </svg>
  );
}

export function Candle() {
  return (
    <svg className="candle" viewBox="0 0 34 56" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="mam-halo">
          <stop offset="0%" stopColor="#f0b13e" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#f0b13e" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="mam-flame" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#e36a12" />
          <stop offset="55%" stopColor="#f7c04a" />
          <stop offset="100%" stopColor="#fff3c4" />
        </linearGradient>
      </defs>
      <circle className="candle-halo" cx="17" cy="14" r="17" fill="url(#mam-halo)" />
      <path
        className="candle-flame"
        d="M17 2 C 22 9, 23 15, 17 22 C 11 15, 12 9, 17 2 Z"
        fill="url(#mam-flame)"
      />
      <line x1="17" y1="22" x2="17" y2="25" stroke="#2a1a0c" strokeWidth="1.5" />
      <path d="M9 25 h16 v28 a2 2 0 0 1 -2 2 h-12 a2 2 0 0 1 -2 -2 z" fill="#efe2c4" />
      <path d="M21 25 c0 4 2 5 2 9" stroke="#c9a774" strokeWidth="1.5" fill="none" />
    </svg>
  );
}

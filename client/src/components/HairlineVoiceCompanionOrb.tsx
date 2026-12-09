import React, { useEffect, useState } from 'react';

export type VoiceOrbState = 'idle' | 'listening' | 'speaking' | 'sos';

interface HairlineVoiceCompanionOrbProps {
  state: VoiceOrbState;
  label?: string;
}

/**
 * Lightweight, accessible Hairline-style isometric wave & beacon SVG indicator
 * honoring prefers-reduced-motion and MedAlert semantic tokens.
 */
export const HairlineVoiceCompanionOrb: React.FC<HairlineVoiceCompanionOrbProps> = ({
  state,
  label,
}) => {
  const [tick, setTick] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq) {
      setReducedMotion(mq.matches);
      const onChange = () => setReducedMotion(mq.matches);
      mq.addEventListener?.('change', onChange);
      return () => mq.removeEventListener?.('change', onChange);
    }
    return undefined;
  }, []);

  useEffect(() => {
    if (reducedMotion || state === 'idle') {
      setTick(0);
      return undefined;
    }
    const intervalMs = state === 'sos' ? 160 : 120;
    const id = window.setInterval(() => {
      setTick((t) => (t + 1) % 24);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [state, reducedMotion]);

  const strokePrimary =
    state === 'sos'
      ? 'var(--color-error)'
      : state === 'listening' || state === 'speaking'
      ? 'var(--color-accent)'
      : 'var(--color-muted)';

  const ringPhase = (offset: number) => {
    if (reducedMotion || state === 'idle') return 0.35;
    const wave = Math.sin(((tick + offset) / 24) * Math.PI * 2);
    return 0.28 + 0.55 * ((wave + 1) / 2);
  };

  const barHeights = [0, 1, 2, 3, 4].map((idx) => {
    if (state === 'idle') return 8;
    if (reducedMotion) return state === 'sos' ? 22 : 16;
    const phase = ((tick * 0.45 + idx * 0.9) % (Math.PI * 2));
    const amp = state === 'speaking' ? 14 : state === 'listening' ? 12 : 16;
    return Math.round(10 + ((Math.sin(phase) + 1) / 2) * amp);
  });

  const statusText =
    label ||
    (state === 'sos'
      ? 'Emergency SOS alert active'
      : state === 'listening'
      ? 'Listening to your voice…'
      : state === 'speaking'
      ? 'Speaking response aloud…'
      : 'Ready for your question');

  return (
    <div className="inline-flex items-center gap-3 rounded-input border border-rule bg-surface px-3.5 py-2.5">
      <svg
        viewBox="0 0 88 56"
        className="h-11 w-16 shrink-0"
        aria-hidden="true"
        fill="none"
      >
        {/* Isometric Hairline acoustic rings */}
        <ellipse
          cx="44"
          cy="28"
          rx="38"
          ry="18"
          stroke={strokePrimary}
          strokeWidth="1.25"
          strokeDasharray={state === 'sos' ? '4 3' : undefined}
          opacity={ringPhase(0)}
        />
        <ellipse
          cx="44"
          cy="28"
          rx="29"
          ry="13.5"
          stroke={strokePrimary}
          strokeWidth="1.25"
          opacity={ringPhase(8)}
        />
        {/* Ground baseline */}
        <line x1="16" y1="28" x2="72" y2="28" stroke="var(--color-rule)" strokeWidth="1" />
        {/* 5 precision audio/beacon bars */}
        {barHeights.map((h, i) => {
          const x = 26 + i * 9;
          const y = 28 - h / 2;
          return (
            <rect
              key={i}
              x={x - 2}
              y={y}
              width="4"
              height={h}
              rx="2"
              fill={strokePrimary}
              opacity={state === 'idle' ? 0.45 : 0.92}
            />
          );
        })}
      </svg>
      <div className="min-w-0">
        <p className="text-xs font-medium text-ink leading-tight">{statusText}</p>
        <p className="text-[11px] font-mono text-muted mt-0.5 uppercase tracking-wide">
          {state === 'sos'
            ? 'PRIORITY SOS'
            : state === 'listening'
            ? 'MIC LIVE'
            : state === 'speaking'
            ? 'AUDIO ACTIVE'
            : 'STANDBY'}
        </p>
      </div>
    </div>
  );
};

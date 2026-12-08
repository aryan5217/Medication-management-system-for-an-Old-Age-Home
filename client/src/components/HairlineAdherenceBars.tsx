import React, { useEffect, useRef, useState } from 'react';
import HL from '../lib/hairline-kernel.js';

export interface AdherenceDayPoint {
  date: string;
  label: string;
  administered: number;
  missed: number;
  eligible: number;
  adherencePct: number | null;
}

interface HairlineAdherenceBarsProps {
  days: AdherenceDayPoint[];
  residentName: string;
}

const hairlineVars = {
  '--hairline-plate': 'var(--color-surface)',
  '--hairline-hi': 'var(--color-accent)',
  '--hairline-edge': 'var(--color-ink)',
  '--hairline-mid': 'var(--color-muted)',
  '--hairline-lo': 'var(--color-rule)',
  '--hairline-stroke': '1.05',
} as React.CSSProperties;

export const HairlineAdherenceBars: React.FC<HairlineAdherenceBarsProps> = ({
  days,
  residentName,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const [activeIdx, setActiveIdx] = useState<number>(-1);
  const items = days.slice(-10);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.innerHTML = '';
    if (items.length === 0) return;

    const bag = HL.disposer();
    HL.inject(document);
    stage.setAttribute('data-hairline', 'adherence-bars');

    const svg = HL.mk('svg', { viewBox: '0 0 400 320', 'aria-hidden': 'true' }, stage);
    const barGap = items.length > 7 ? 12.5 : 15;
    const barW = items.length > 7 ? 8.5 : 10;
    const depth = 16;
    const totalSpan = items.length * barGap;

    const C = HL.Cam(45, 0.5, items.length > 7 ? 2.15 : 2.35);
    HL.fit(
      C,
      [
        [-2, -2, 0],
        [totalSpan + 4, depth + 2, 0],
        [totalSpan + 4, -2, 0],
        [-2, depth + 2, 0],
        [0, 0, 38],
      ],
      200,
      174
    );
    const P = HL.proj(C);
    const front = HL.facing(C);

    const g = HL.mk('g', {}, svg);
    const [baseRing, baseInner] = HL.rings(-3, -3, totalSpan + 1, depth + 3, 5, 1.4);
    HL.reflect(svg, g, P, front, baseRing, 0, 8);
    const baseSolid = HL.solid(g);
    HL.put(baseSolid, HL.prism(P, front, baseRing, baseInner, 0, 3.2));

    const bars = items.map((d, i) => {
      const x0 = i * barGap;
      const x1 = x0 + barW;
      const [ring, inner] = HL.rings(x0, 2, x1, depth - 2, 2.5, 0.85);
      const solid = HL.solid(g);
      const center = P((x0 + x1) / 2, depth / 2, 12);
      const pct = d.adherencePct === null ? 0 : d.adherencePct;
      const restZ = d.eligible === 0 ? 5.5 : 6 + (pct / 100) * 28;
      const tw = HL.tween(restZ, 360);
      return {
        i,
        d,
        ring,
        inner,
        solid,
        cx: center[0],
        cy: center[1],
        restZ,
        tw,
        lastZ: NaN,
        lastActive: false,
      };
    });

    let hovered = -1;

    const drawBar = (b: (typeof bars)[number], zVal: number, isActive: boolean) => {
      if (Math.abs(zVal - b.lastZ) < 0.01 && isActive === b.lastActive) return;
      b.lastZ = zVal;
      b.lastActive = isActive;
      HL.put(b.solid, HL.prism(P, front, b.ring, b.inner, 3.2, zVal));
      if (isActive) {
        b.solid.sil.setAttribute('class', 'hi');
        b.solid.cr.setAttribute('class', 'hi');
      } else if (b.d.missed > 0) {
        b.solid.sil.setAttribute('class', 'sil');
        b.solid.cr.setAttribute('class', 'nf dash');
      } else {
        b.solid.sil.setAttribute('class', 'sil');
        b.solid.cr.setAttribute('class', 'nf');
      }
    };

    bars.forEach((b) => drawBar(b, b.restZ, false));

    const loop = HL.register(stage, (_dt: number, now: number) => {
      let moving = false;
      for (const b of bars) {
        const z = HL.tval(b.tw, now);
        const isActive = b.i === hovered;
        drawBar(b, z, isActive);
        if (!HL.tdone(b.tw, now)) moving = true;
      }
      return moving;
    });

    const retarget = (nextIdx: number) => {
      if (nextIdx === hovered) return;
      hovered = nextIdx;
      const now = performance.now();
      for (const b of bars) {
        const target = b.i === hovered ? b.restZ + 5 : b.restZ;
        HL.tset(b.tw, target, now, 0);
      }
      setActiveIdx(nextIdx);
      loop.wake();
    };

    const unptr = HL.pointer(stage, {
      move: ([sx, sy]: number[]) => {
        let best = -1;
        let bestDist = 42;
        for (const b of bars) {
          const dist = Math.hypot(sx - b.cx, sy - b.cy);
          if (dist < bestDist) {
            bestDist = dist;
            best = b.i;
          }
        }
        retarget(best);
      },
      leave: () => retarget(-1),
    });
    bag.add(unptr);

    return () => {
      loop.unregister();
      bag.dispose();
    };
  }, [days]);

  const activeDay = activeIdx >= 0 && activeIdx < items.length ? items[activeIdx] : null;
  const fallbackDay = items.length > 0 ? items[items.length - 1] : null;
  const shownDay = activeDay || fallbackDay;

  return (
    <div className="space-y-3">
      <div
        ref={stageRef}
        style={hairlineVars}
        className="w-full aspect-[5/4] max-h-[260px] rounded-card border border-rule bg-paper-2 overflow-hidden select-none"
        role="img"
        aria-label={`Weekly adherence hairline ledger chart for ${residentName}`}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <p aria-live="polite" className="font-mono text-ink">
          {shownDay
            ? shownDay.eligible > 0
              ? `${shownDay.date}: ${shownDay.adherencePct}% adherence (${shownDay.administered}/${shownDay.eligible} eligible, ${shownDay.missed} missed)`
              : `${shownDay.date}: No eligible past/due doses yet`
            : 'No schedule points in selected range'}
        </p>
        <div className="flex flex-wrap gap-1">
          {items.map((d, idx) => (
            <button
              key={d.date}
              type="button"
              onFocus={() => setActiveIdx(idx)}
              onBlur={() => setActiveIdx(-1)}
              onClick={() => setActiveIdx(idx === activeIdx ? -1 : idx)}
              aria-label={`${d.date}: ${d.adherencePct ?? 0}% adherence`}
              className={`rounded px-1.5 py-0.5 font-mono text-[11px] border transition-colors duration-micro ${
                activeIdx === idx
                  ? 'border-accent bg-success-soft text-success-ink'
                  : d.missed > 0
                  ? 'border-error/40 bg-error-soft text-error-ink'
                  : 'border-rule bg-surface text-muted hover:text-ink'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

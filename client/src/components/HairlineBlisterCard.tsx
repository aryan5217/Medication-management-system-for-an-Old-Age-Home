import React, { useEffect, useRef, useState } from 'react';
import HL from '../lib/hairline-kernel.js';

const SLOTS = [
  { time: '07:30', label: '07:30 Prior round' },
  { time: '08:00', label: '08:00 Morning check' },
  { time: '14:00', label: '14:00 Afternoon' },
  { time: '20:00', label: '20:00 Evening' },
] as const;

const N = SLOTS.length;
const STEP_X = 27;
const POD_W = 20;
const Y0 = 6;
const Y1 = 30;
const CARD_H = 5;
const CARD_X0 = -6;
const CARD_X1 = (N - 1) * STEP_X + POD_W + 6;
const CARD_Y0 = -4;
const CARD_Y1 = 40;
const LIFT_Z = 19;
const STAMP_Z = 4.2;
const DUE_Z = 15.5;
const FOCUS_POD = 1;
const STAGGER_MS = 45;

const hairlineVars = {
  '--hairline-plate': 'var(--color-surface)',
  '--hairline-hi': 'var(--color-accent)',
  '--hairline-edge': 'var(--color-ink)',
  '--hairline-mid': 'var(--color-muted)',
  '--hairline-lo': 'var(--color-rule)',
  '--hairline-stroke': '1.05',
} as React.CSSProperties;

interface HairlineBlisterCardProps {
  verified: boolean;
  onToggleVerified: () => void;
}

export const HairlineBlisterCard: React.FC<HairlineBlisterCardProps> = ({
  verified,
  onToggleVerified,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef(onToggleVerified);
  toggleRef.current = onToggleVerified;
  const verifiedRef = useRef(verified);
  verifiedRef.current = verified;

  const syncRef = useRef<((isVerified: boolean, hoverIdx: number) => void) | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const bag = HL.disposer();
    HL.inject(document);

    stage.setAttribute('data-hairline', 'dose-blister');
    const svg = HL.mk('svg', { viewBox: '0 0 400 320', 'aria-hidden': 'true' }, stage);

    const C = HL.Cam(45, 0.5, 1.88);
    HL.fit(
      C,
      [
        [CARD_X0, CARD_Y0, 0],
        [CARD_X1, CARD_Y1, 0],
        [CARD_X1, CARD_Y0, 0],
        [CARD_X0, CARD_Y1, 0],
        [CARD_X0, CARD_Y0, CARD_H + LIFT_Z],
      ],
      200,
      166,
    );
    const P = HL.proj(C);
    const front = HL.facing(C);

    const g = HL.mk('g', {}, svg);
    const [baseRing, baseInner] = HL.rings(CARD_X0, CARD_Y0, CARD_X1, CARD_Y1, 5.5, 1.8);
    HL.reflect(svg, g, P, front, baseRing, 0, 12);
    HL.put(HL.solid(g), HL.prism(P, front, baseRing, baseInner, 0, CARD_H));

    HL.mk(
      'path',
      {
        d: HL.seg(P(CARD_X0 + 4, CARD_Y1 - 5, CARD_H), P(CARD_X1 - 4, CARD_Y1 - 5, CARD_H)),
        class: 'nf dash',
      },
      g,
    );

    const pods = SLOTS.map((_, i) => {
      const x0 = i * STEP_X;
      const x1 = x0 + POD_W;
      const grp = HL.mk('g', {}, g);
      const [wellRing, wellInner] = HL.rings(x0 + 1, Y0 + 1, x1 - 1, Y1 - 1, 5, 1.3);
      HL.put(HL.solid(grp), HL.prism(P, front, wellRing, wellInner, CARD_H - 0.5, CARD_H + 1.5));

      const [capRing, capInner] = HL.rings(x0 + 2.2, Y0 + 2.2, x1 - 2.2, Y1 - 2.2, 4.5, 1.4);
      const cap = HL.solid(grp);
      const creaseLine = HL.mk('path', { class: 'nf lo' }, grp);
      const pips: SVGCircleElement[] = [];
      for (let k = 0; k < N; k++) {
        pips.push(HL.mk('circle', { r: 1.05, class: 'dot off' }, grp));
      }

      const startZ = i === FOCUS_POD ? (verifiedRef.current ? STAMP_Z : DUE_Z) : i === 0 ? 7.5 : 10.5;
      return {
        i,
        x0,
        x1,
        capRing,
        capInner,
        cap,
        creaseLine,
        pips,
        h: HL.tween(startZ),
        drawn: NaN,
      };
    });

    const mid = (i: number) => P(i * STEP_X + POD_W / 2, (Y0 + Y1) / 2, CARD_H);
    const c0 = mid(0);
    const c1 = mid(1);
    const dv = [c1[0] - c0[0], c1[1] - c0[1]];
    const py0 = P(0, 0, 0);
    const py1 = P(0, 1, 0);
    const ey = [py1[0] - py0[0], py1[1] - py0[1]];
    const HALF_Y = (Y1 - Y0) / 2 + 8;
    const det = dv[0] * ey[1] - dv[1] * ey[0];

    const hit = ([x, y]: number[]): number => {
      const qx = x - c0[0];
      const qy = y - c0[1];
      const s = (qx * ey[1] - qy * ey[0]) / det;
      const r = (dv[0] * qy - dv[1] * qx) / det;
      if (Math.abs(r) > HALF_Y || s < -0.55 || s > N - 0.45) return -1;
      return HL.clamp(Math.round(s), 0, N - 1);
    };

    const drawPod = (pod: (typeof pods)[number], hVal: number) => {
      if (Math.abs(hVal - pod.drawn) < 0.01) return;
      pod.drawn = hVal;
      const zTop = CARD_H + hVal;
      HL.put(pod.cap, HL.prism(P, front, pod.capRing, pod.capInner, CARD_H + 1.5, zTop));
      pod.creaseLine.setAttribute(
        'd',
        HL.seg(P(pod.x0 + 5.5, Y0 + 7, zTop), P(pod.x1 - 5.5, Y0 + 7, zTop)),
      );
      for (let k = 0; k < N; k++) {
        HL.place(pod.pips[k], P(pod.x0 + 5.5 + k * 3.1, Y1 - 5, zTop));
      }
    };

    const loop = HL.register(stage, (_dt, now) => {
      let moving = false;
      for (const pod of pods) {
        drawPod(pod, HL.tval(pod.h, now));
        if (!HL.tdone(pod.h, now)) moving = true;
      }
      return moving;
    });
    bag.add(loop.unregister);

    let act = -1;

    const applyState = (isVerified: boolean, hoverIdx: number, immediate = false) => {
      const now = performance.now();
      const from = hoverIdx >= 0 ? hoverIdx : FOCUS_POD;
      for (const pod of pods) {
        const restTarget =
          pod.i === FOCUS_POD
            ? isVerified
              ? STAMP_Z
              : DUE_Z
            : pod.i === 0
              ? 6.5
              : pod.i === 2
                ? 11
                : 9.5;
        const target =
          hoverIdx >= 0
            ? pod.i === hoverIdx
              ? pod.i === FOCUS_POD && isVerified
                ? STAMP_Z + 4
                : LIFT_Z
              : restTarget * 0.88
            : restTarget;

        HL.tset(pod.h, target, now, immediate ? 0 : Math.abs(pod.i - from) * STAGGER_MS);
        const bright = hoverIdx >= 0 ? pod.i === hoverIdx : pod.i === FOCUS_POD;
        pod.cap.sil.classList.toggle('hi', bright);
        pod.creaseLine.classList.toggle('hi', bright);
        for (let k = 0; k < N; k++) {
          const cls =
            k <= pod.i ? (bright && k === pod.i ? 'dot' : 'dot m') : 'dot off';
          pod.pips[k].setAttribute('class', cls);
        }
        if (immediate) drawPod(pod, target);
      }
      if (!immediate) loop.wake();
    };

    syncRef.current = (isVerified: boolean, hoverIdx: number) => {
      applyState(isVerified, hoverIdx, false);
    };

    applyState(verifiedRef.current, -1, true);

    bag.add(
      HL.pointer(stage, {
        move: (p) => {
          const idx = hit(p);
          if (idx === act) return;
          act = idx;
          setHoveredIdx(idx >= 0 ? idx : null);
          applyState(verifiedRef.current, idx, false);
        },
        down: (p) => {
          const idx = hit(p);
          if (idx === FOCUS_POD) {
            toggleRef.current();
          } else if (idx >= 0) {
            setHoveredIdx(idx);
            applyState(verifiedRef.current, idx, false);
          }
        },
        leave: () => {
          act = -1;
          setHoveredIdx(null);
          applyState(verifiedRef.current, -1, false);
        },
      }),
    );

    bag.add(() => svg.replaceChildren());
    return bag.dispose;
  }, []);

  useEffect(() => {
    syncRef.current?.(verified, hoveredIdx ?? -1);
  }, [verified, hoveredIdx]);

  const readoutText =
    hoveredIdx === null
      ? verified
        ? '08:00 given'
        : '08:00 due'
      : `dose ${SLOTS[hoveredIdx].time}`;

  return (
    <div className="rounded-input border border-rule bg-paper-2/55 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-mono text-muted">blister-strip</span>
        <span className="font-mono font-medium text-accent tabular-nums" aria-live="polite">
          {readoutText}
        </span>
      </div>

      <div
        ref={stageRef}
        className="w-full max-w-full cursor-pointer rounded-input bg-surface border border-rule"
        style={{ ...hairlineVars, aspectRatio: '5 / 3' }}
        role="img"
        aria-label="Interactive isometric blister strip showing four daily dose cells with 08:00 verification slot"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1" role="group" aria-label="Inspect dose cells">
          {SLOTS.map((slot, idx) => {
            const isFocus = idx === FOCUS_POD;
            const isHighlighted = hoveredIdx !== null ? hoveredIdx === idx : isFocus;
            return (
              <button
                key={slot.time}
                type="button"
                onClick={() => {
                  if (isFocus) {
                    setHoveredIdx(null);
                    onToggleVerified();
                  } else {
                    setHoveredIdx((prev) => (prev === idx ? null : idx));
                  }
                }}
                aria-label={isFocus ? `${slot.label}, toggle verification stamp` : slot.label}
                aria-pressed={isFocus ? verified : isHighlighted}
                className={`rounded-input px-2 py-1 font-mono text-[11px] tabular-nums transition-colors duration-micro ${
                  isHighlighted
                    ? 'bg-accent text-accent-ink font-medium'
                    : 'bg-surface text-muted border border-rule hover:text-ink'
                }`}
              >
                {slot.time}
              </button>
            );
          })}
        </div>
        <span className="text-[11px] text-muted">Click 08:00 to stamp</span>
      </div>
    </div>
  );
};

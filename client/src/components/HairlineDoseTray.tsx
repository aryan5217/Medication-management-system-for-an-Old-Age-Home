import React, { useEffect, useRef, useState } from 'react';
import HL from '../lib/hairline-kernel.js';

export type RoundSlotId = 'morning' | 'afternoon' | 'evening' | 'night';

const SLOT_META: Array<{ id: RoundSlotId; time: string; label: string }> = [
  { id: 'morning', time: '07:30', label: 'Early round' },
  { id: 'afternoon', time: '12:30', label: 'Afternoon' },
  { id: 'evening', time: '17:30', label: 'Evening' },
  { id: 'night', time: '21:30', label: 'Night round' },
];

const N = SLOT_META.length;
const W = 90;
const D = 20;
const G = 26;
const X0 = -6;
const X1 = W + 6;
const Y0 = -6;
const Y1 = (N - 1) * G + D + 6;
const WH = 14;
const WT = 2.6;
const CAP_H = 8;
const BASE_H = 7;
const LIFT = 18;
const REST_Z = [1.5, 6, 0, 0];
const TOUR_STOPS: Array<[number, number] | null> = [
  [247, 146],
  [216, 162],
  [184, 178],
  [153, 193],
  null,
];

const LR = (pts: number[][]) =>
  pts[0][0] <= pts[pts.length - 1][0] ? pts : pts.slice().reverse();

interface HairlineDoseTrayProps {
  activeShift: RoundSlotId;
  onSelectShift: (id: RoundSlotId) => void;
}

export const HairlineDoseTray: React.FC<HairlineDoseTrayProps> = ({
  activeShift,
  onSelectShift,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<{
    setSelected: (idx: number) => void;
    toggleTour: () => void;
    stopTour: () => void;
  } | null>(null);
  const onSelectRef = useRef(onSelectShift);
  onSelectRef.current = onSelectShift;

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [touring, setTouring] = useState(false);

  const selectedIdx = SLOT_META.findIndex((s) => s.id === activeShift);
  const effectiveIdx = hoveredIdx !== null ? hoveredIdx : selectedIdx >= 0 ? selectedIdx : 1;

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const bag = HL.disposer();
    HL.inject(document);

    stage.setAttribute('data-hairline', 'dose-tray');
    const svg = HL.mk('svg', { viewBox: '0 0 400 320', 'aria-hidden': 'true' }, stage);

    const C = HL.Cam(45, 0.5, 1.72);
    HL.fit(
      C,
      [
        [X0, Y0, 0],
        [X1, Y1, -6],
        [X1, Y0, 0],
        [X0, Y1, 0],
        [X0, Y0, BASE_H + CAP_H + LIFT],
      ],
      200,
      166,
    );
    const P = HL.proj(C);
    const front = HL.facing(C);
    const outer = HL.rrect(X0, Y0, X1, Y1, 6, 6);
    const inner = HL.rrect(X0 + WT, Y0 + WT, X1 - WT, Y1 - WT, 3.6, 6);

    const g = HL.mk('g', {}, svg);
    HL.reflect(svg, g, P, front, outer, 0, 14);

    // Far chassis rim
    const farPaths: Array<[string, string]> = [
      [HL.poly(HL.hull(HL.ringAt(P, outer, 0).concat(HL.ringAt(P, outer, WH)))), 'sil'],
      [HL.poly(HL.ringAt(P, inner, WH)), 'nf'],
      [HL.open(HL.ringAt(P, HL.run(inner, (q) => !front(q)), 2)), 'nf lo'],
    ];
    for (const [d, cls] of farPaths) {
      HL.mk('path', { d, class: cls }, g);
    }

    const pods: Array<{
      i: number;
      yb: number;
      pill: SVGEllipseElement;
      capRing: ReturnType<typeof HL.rings>[0];
      capInner: ReturnType<typeof HL.rings>[1];
      capSil: SVGPathElement;
      capCr: SVGPathElement;
      ridge: SVGPathElement;
      dots: SVGCircleElement[];
      z: ReturnType<typeof HL.tween>;
      lastZ: number;
    }> = [];

    for (let i = 0; i < N; i++) {
      const yb = i * G;
      const grp = HL.mk('g', {}, g);
      const [wellRing, wellInner] = HL.rings(4, yb + 1.5, W - 4, yb + D - 1.5, 4, 1.4);
      const wellPaths = HL.prism(P, front, wellRing, wellInner, 2, BASE_H);
      HL.mk('path', { d: wellPaths.sil }, grp);
      HL.mk('path', { d: wellPaths.crease, class: 'nf lo' }, grp);

      const pillCenter = P(W * 0.3, yb + D * 0.5, BASE_H + 0.5);
      const pill = HL.mk(
        'ellipse',
        { cx: pillCenter[0], cy: pillCenter[1], rx: 7, ry: 3.4, class: 'lo' },
        grp,
      );

      const [capRing, capInner] = HL.rings(2, yb, W - 2, yb + D, 4.5, 1.6);
      const capSil = HL.mk('path', { class: 'sil' }, grp);
      const capCr = HL.mk('path', { class: 'nf lo' }, grp);
      const ridge = HL.mk('path', { class: 'nf' }, grp);

      const dots: SVGCircleElement[] = [];
      for (let k = 0; k < N; k++) {
        dots.push(HL.mk('circle', { r: 1.2, class: 'dot off' }, grp));
      }

      pods.push({
        i,
        yb,
        pill,
        capRing,
        capInner,
        capSil,
        capCr,
        ridge,
        dots,
        z: HL.tween(BASE_H + REST_Z[i]),
        lastZ: NaN,
      });
    }

    // Near chassis wall + front finger notch (honest painter order)
    const iF = LR(HL.ringAt(P, HL.run(inner, front), WH));
    const oT = LR(HL.ringAt(P, HL.run(outer, front), WH));
    const oB = LR(HL.ringAt(P, HL.run(outer, front), 0));
    const midX = (X0 + X1) / 2;
    const onFront = (ring: ReturnType<typeof HL.rrect>) => ring.map((q) => P(q.u, Y1, q.v));
    const nearPaths: Array<[string, string]> = [
      [HL.poly([...iF, oT[oT.length - 1], ...oB.slice().reverse(), oT[0]]), 'fo'],
      [HL.open(oT), 'nf lo'],
      [HL.open(iF), 'nf'],
      [HL.open([oT[0], ...oB, oT[oT.length - 1]]), 'nf sil'],
      [HL.poly(onFront(HL.rrect(midX - 12, 4.5, midX + 12, 9.5, 2.2, 5))), 'nf'],
      [HL.poly(onFront(HL.rrect(midX - 10, 5.8, midX + 10, 8.2, 1.2, 5))), 'nf lo'],
    ];
    for (const [d, cls] of nearPaths) {
      HL.mk('path', { d, class: cls }, g);
    }

    // Static resting hit bands (rule 01: never measure moving geometry)
    const mid = (i: number) => P(W / 2, i * G + D / 2, BASE_H);
    const c0 = mid(0);
    const c1 = mid(1);
    const stepVec = [c1[0] - c0[0], c1[1] - c0[1]];
    const px0 = P(0, 0, 0);
    const px1 = P(1, 0, 0);
    const ex = [px1[0] - px0[0], px1[1] - px0[1]];
    const HALF_W = W / 2 + 8;
    const det = stepVec[0] * ex[1] - stepVec[1] * ex[0];

    const hit = ([x, y]: number[]): number => {
      const qx = x - c0[0];
      const qy = y - c0[1];
      const s = (qx * ex[1] - qy * ex[0]) / det;
      const r = (stepVec[0] * qy - stepVec[1] * qx) / det;
      if (Math.abs(r) > HALF_W || s < -0.55 || s > N - 0.45) return -1;
      return HL.clamp(Math.round(s), 0, N - 1);
    };

    const drawPod = (pod: (typeof pods)[number], zVal: number) => {
      if (Math.abs(zVal - pod.lastZ) < 0.01) return;
      pod.lastZ = zVal;
      const zTop = zVal + CAP_H;
      const capPaths = HL.prism(P, front, pod.capRing, pod.capInner, zVal, zTop);
      pod.capSil.setAttribute('d', capPaths.sil);
      pod.capCr.setAttribute('d', capPaths.crease);
      pod.ridge.setAttribute(
        'd',
        HL.seg(P(W * 0.52, pod.yb + 5, zTop), P(W - 8, pod.yb + 5, zTop)),
      );
      for (let k = 0; k < N; k++) {
        HL.place(pod.dots[k], P(12 + k * 6.5, pod.yb + D / 2, zTop));
      }
    };

    const loop = HL.register(stage, (_dt, now) => {
      let moving = false;
      for (const pod of pods) {
        drawPod(pod, HL.tval(pod.z, now));
        if (!HL.tdone(pod.z, now)) moving = true;
      }
      return moving;
    });
    bag.add(loop.unregister);

    let act = -1;
    let chosenIdx = selectedIdx >= 0 ? selectedIdx : 0;
    let activeTour: { stop: () => void } | null = null;

    const applyVisuals = (focusIdx: number, isPointerHover: boolean) => {
      const now = performance.now();
      const from = focusIdx >= 0 ? focusIdx : chosenIdx;
      for (const pod of pods) {
        const isActivePod = pod.i === focusIdx;
        const targetZ = isPointerHover
          ? isActivePod
            ? BASE_H + LIFT
            : BASE_H + (pod.i === from ? 1 : 0)
          : isActivePod
            ? BASE_H + 10
            : BASE_H + REST_Z[pod.i] * 0.35;
        const delay = Math.abs(pod.i - from) * 45;
        HL.tset(pod.z, targetZ, now, delay);
        pod.capSil.classList.toggle('hi', isActivePod);
        pod.ridge.classList.toggle('hi', isActivePod);
        pod.pill.classList.toggle('hi', isPointerHover && isActivePod);
        for (let k = 0; k < N; k++) {
          const cls = k <= pod.i ? (isActivePod && k === pod.i ? 'dot' : 'dot m') : 'dot off';
          pod.dots[k].setAttribute('class', cls);
        }
      }
      loop.wake();
    };

    for (const pod of pods) {
      drawPod(pod, BASE_H + (pod.i === chosenIdx ? 10 : REST_Z[pod.i] * 0.35));
    }
    applyVisuals(chosenIdx, false);

    bag.add(
      HL.pointer(stage, {
        move: (p) => {
          const idx = hit(p);
          if (idx === act) return;
          act = idx;
          setHoveredIdx(idx >= 0 ? idx : null);
          if (idx >= 0) {
            applyVisuals(idx, true);
          } else {
            applyVisuals(chosenIdx, false);
          }
        },
        down: (p) => {
          const idx = hit(p);
          if (idx >= 0) {
            chosenIdx = idx;
            onSelectRef.current(SLOT_META[idx].id);
            applyVisuals(idx, true);
          }
        },
        leave: () => {
          act = -1;
          setHoveredIdx(null);
          applyVisuals(chosenIdx, false);
        },
      }),
    );

    controllerRef.current = {
      setSelected: (idx: number) => {
        chosenIdx = idx;
        if (act < 0) applyVisuals(idx, false);
      },
      toggleTour: () => {
        if (activeTour) {
          activeTour.stop();
          activeTour = null;
          setTouring(false);
          return;
        }
        setTouring(true);
        activeTour = HL.tour(stage, TOUR_STOPS, (stopIdx) => {
          if (stopIdx >= TOUR_STOPS.length - 1) {
            setTouring(false);
            activeTour = null;
          }
        });
      },
      stopTour: () => {
        if (activeTour) {
          activeTour.stop();
          activeTour = null;
          setTouring(false);
        }
      },
    };

    bag.add(() => {
      controllerRef.current?.stopTour();
      svg.replaceChildren();
    });

    return bag.dispose;
  }, []);

  useEffect(() => {
    if (selectedIdx >= 0) {
      controllerRef.current?.setSelected(selectedIdx);
    }
  }, [selectedIdx]);

  return (
    <div className="rounded-card border border-rule bg-surface p-4 space-y-3 shadow-card">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-mono text-muted">daily-cassette</span>
        <span className="font-mono font-medium text-accent tabular-nums" aria-live="polite">
          slot {SLOT_META[effectiveIdx].time}
        </span>
      </div>

      <div
        ref={stageRef}
        className="w-full cursor-pointer rounded-input border border-rule bg-paper-2/40"
        style={
          {
            '--hairline-plate': 'var(--color-surface)',
            '--hairline-hi': 'var(--color-accent)',
            '--hairline-edge': 'var(--color-ink)',
            '--hairline-mid': 'var(--color-muted)',
            '--hairline-lo': 'var(--color-rule)',
            '--hairline-stroke': '1.1',
          } as React.CSSProperties
        }
        aria-label="Interactive isometric four-compartment daily medication cassette"
      />

      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-1">
          {SLOT_META.map((slot, idx) => (
            <button
              key={slot.id}
              type="button"
              onClick={() => onSelectShift(slot.id)}
              aria-pressed={effectiveIdx === idx}
              className={`rounded-input px-2 py-1 font-mono text-xs tabular-nums transition-colors duration-micro ${
                effectiveIdx === idx
                  ? 'bg-accent text-accent-ink font-medium'
                  : 'bg-paper-2 text-muted hover:text-ink border border-rule'
              }`}
            >
              {slot.time}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => controllerRef.current?.toggleTour()}
          aria-pressed={touring}
          className="rounded-input border border-rule bg-paper-2 px-2.5 py-1 font-mono text-xs text-ink hover:bg-paper-3 transition-colors duration-micro whitespace-nowrap"
        >
          {touring ? 'Stop tour' : 'Play tour'}
        </button>
      </div>
    </div>
  );
};

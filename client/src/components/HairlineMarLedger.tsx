import React, { useEffect, useRef, useState } from 'react';
import HL from '../lib/hairline-kernel.js';

export type FeatureWorkflowKey = 'mar' | 'resident' | 'inventory';

const SHEETS: Array<{ key: FeatureWorkflowKey; code: string; label: string }> = [
  { key: 'mar', code: '01', label: 'MAR verification' },
  { key: 'resident', code: '02', label: 'Resident profile' },
  { key: 'inventory', code: '03', label: 'Stock & expiry' },
];

const N = SHEETS.length;
const W = 86;
const H = 56;
const G = 24;
const TW = 22;
const TH = 7.5;
const TABS = [6, 32, 58];
const TK = 1.6;
const BACK = -22;
const FWD = 18;
const LIFT = 15;
const STAGGER_MS = 45;
const X0 = -6;
const X1 = W + 6;
const Y0 = -10;
const Y1 = (N - 1) * G + 10;
const WH = 18;
const WR = 6;
const WT = 2.6;
const TOUR_STOPS: Array<[number, number] | null> = [
  [229, 129],
  [200, 144],
  [171, 159],
  null,
];

const LR = (pts: number[][]) =>
  pts[0][0] <= pts[pts.length - 1][0] ? pts : pts.slice().reverse();

const hairlineVars = {
  '--hairline-plate': 'var(--color-surface)',
  '--hairline-hi': 'var(--color-accent)',
  '--hairline-edge': 'var(--color-ink)',
  '--hairline-mid': 'var(--color-muted)',
  '--hairline-lo': 'var(--color-rule)',
  '--hairline-stroke': '1.05',
} as React.CSSProperties;

interface HairlineMarLedgerProps {
  activeTab: FeatureWorkflowKey;
  onSelectTab: (tab: FeatureWorkflowKey) => void;
}

export const HairlineMarLedger: React.FC<HairlineMarLedgerProps> = ({
  activeTab,
  onSelectTab,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const onSelectRef = useRef(onSelectTab);
  onSelectRef.current = onSelectTab;

  const selectedIdx = Math.max(
    0,
    SHEETS.findIndex((s) => s.key === activeTab),
  );
  const selectedRef = useRef(selectedIdx);
  selectedRef.current = selectedIdx;

  const controllerRef = useRef<{
    setSelected: (idx: number) => void;
    toggleTour: () => void;
    stopTour: () => void;
  } | null>(null);

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [touring, setTouring] = useState(false);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const bag = HL.disposer();
    HL.inject(document);

    stage.setAttribute('data-hairline', 'mar-ledger');
    const svg = HL.mk('svg', { viewBox: '0 0 400 320', 'aria-hidden': 'true' }, stage);

    const C = HL.Cam(45, 0.5, 1.72);
    HL.fit(
      C,
      [
        [X0, Y0, 0],
        [X1, Y1, -8],
        [X1, Y0, 0],
        [X0, Y1, 0],
        [X0, Y0, H + TH + LIFT],
      ],
      200,
      166,
    );
    const P = HL.proj(C);
    const front = HL.facing(C);
    const outer = HL.rrect(X0, Y0, X1, Y1, WR, 6);
    const inner = HL.rrect(X0 + WT, Y0 + WT, X1 - WT, Y1 - WT, WR - WT, 6);

    const g = HL.mk('g', {}, svg);
    HL.reflect(svg, g, P, front, outer, 0, 14);

    // Far tray wall
    const farPaths: Array<[string, string]> = [
      [HL.poly(HL.hull(HL.ringAt(P, outer, 0).concat(HL.ringAt(P, outer, WH)))), 'sil'],
      [HL.poly(HL.ringAt(P, inner, WH)), 'nf'],
      [HL.open(HL.ringAt(P, HL.run(inner, (q) => !front(q)), 2.5)), 'nf lo'],
    ];
    for (const [d, cls] of farPaths) HL.mk('path', { d, class: cls }, g);

    const sheets = SHEETS.map((_, i) => {
      const t0 = TABS[i];
      const shape = HL.rrect(0, 0, W, H, 1.8, 2).map((q) => [q.u, q.v]);
      const grp = HL.mk('g', {}, g);
      const back = HL.mk('path', { class: 'lo' }, grp);
      const face = HL.mk('path', { class: 'sil' }, grp);
      const tab = HL.mk('path', { class: 'sil' }, grp);
      const head = HL.mk('path', { class: 'nf' }, grp);
      const rules = HL.mk('path', { class: 'nf lo' }, grp);
      const dots: SVGCircleElement[] = [];
      for (let k = 0; k < N; k++) {
        dots.push(HL.mk('circle', { r: 1.2, class: 'dot off' }, grp));
      }
      return {
        i,
        t0,
        shape,
        back,
        face,
        tab,
        head,
        rules,
        dots,
        a: HL.tween(i === selectedRef.current ? 0 : -14),
        z: HL.tween(i === selectedRef.current ? 6 : 0),
      };
    });

    // Near tray wall
    const iF = LR(HL.ringAt(P, HL.run(inner, front), WH));
    const oT = LR(HL.ringAt(P, HL.run(outer, front), WH));
    const oB = LR(HL.ringAt(P, HL.run(outer, front), 0));
    const hx = (X0 + X1) / 2;
    const onFront = (ring: ReturnType<typeof HL.rrect>) => ring.map((q) => P(q.u, Y1, q.v));
    const nearPaths: Array<[string, string]> = [
      [HL.poly([...iF, oT[oT.length - 1], ...oB.slice().reverse(), oT[0]]), 'fo'],
      [HL.open(oT), 'nf lo'],
      [HL.open(iF), 'nf'],
      [HL.open([oT[0], ...oB, oT[oT.length - 1]]), 'nf sil'],
      [HL.poly(onFront(HL.rrect(hx - 11, 5.5, hx + 11, 11.5, 2.5, 5))), 'nf'],
      [HL.poly(onFront(HL.rrect(hx - 9.2, 7.2, hx + 9.2, 9.8, 1.3, 5))), 'nf lo'],
    ];
    for (const [d, cls] of nearPaths) HL.mk('path', { d, class: cls }, g);

    const drawSheet = (i: number, th: number, lift: number) => {
      const sh = sheets[i];
      const yb = i * G;
      const radAngle = (th * Math.PI) / 180;
      const s = Math.sin(radAngle);
      const c = Math.cos(radAngle);
      const w = (u: number, v: number) => P(u, yb + v * s, v * c + lift);
      const wb = (u: number, v: number) => P(u, yb + v * s - TK * c, v * c + TK * s + lift);
      const tabPoly = [
        w(sh.t0, H - 1),
        w(sh.t0 + TW, H - 1),
        w(sh.t0 + TW, H + TH),
        w(sh.t0, H + TH),
      ];
      sh.back.setAttribute('d', HL.poly(sh.shape.map((p) => wb(p[0], p[1]))));
      sh.face.setAttribute('d', HL.poly(sh.shape.map((p) => w(p[0], p[1]))));
      sh.tab.setAttribute('d', HL.poly(tabPoly));
      sh.head.setAttribute('d', HL.seg(w(7, H - 11), w(W - 7, H - 11)));
      sh.rules.setAttribute(
        'd',
        [H - 19, H - 27, H - 35, H - 43].map((v) => HL.seg(w(7, v), w(W - 7, v))).join(''),
      );
      sh.dots.forEach((el, k) => {
        HL.place(el, w(sh.t0 + TW / 2 + (k - 1) * 4.5, H + TH / 2));
      });
    };

    // Static hit bands along resting top edges (rule 01)
    const top = (i: number) => {
      const angle = (-12 * Math.PI) / 180;
      return P(W / 2, i * G + H * Math.sin(angle), H * Math.cos(angle));
    };
    const c0 = top(0);
    const c1 = top(1);
    const dv = [c1[0] - c0[0], c1[1] - c0[1]];
    const px0 = P(0, 0, 0);
    const px1 = P(1, 0, 0);
    const ex = [px1[0] - px0[0], px1[1] - px0[1]];
    const HALF = W / 2 + 6;
    const det = dv[0] * ex[1] - dv[1] * ex[0];

    const hit = ([x, y]: number[]): number => {
      const qx = x - c0[0];
      const qy = y - c0[1];
      const s = (qx * ex[1] - qy * ex[0]) / det;
      const r = (dv[0] * qy - dv[1] * qx) / det;
      if (Math.abs(r) > HALF || s < -0.55 || s > N - 0.45) return -1;
      return HL.clamp(Math.round(s), 0, N - 1);
    };

    const loop = HL.register(stage, (_dt, now) => {
      let moving = false;
      sheets.forEach((sh, i) => {
        drawSheet(i, HL.tval(sh.a, now), HL.tval(sh.z, now));
        if (!HL.tdone(sh.a, now) || !HL.tdone(sh.z, now)) moving = true;
      });
      return moving;
    });
    bag.add(loop.unregister);

    let act = -1;
    let activeTour: { stop: () => void } | null = null;

    const applyVisuals = (focusIdx: number, isHover: boolean, immediate = false) => {
      const now = performance.now();
      const targetActive = focusIdx >= 0 ? focusIdx : selectedRef.current;
      sheets.forEach((sh, i) => {
        const delay = immediate ? 0 : Math.abs(i - targetActive) * STAGGER_MS;
        const th = isHover
          ? i < targetActive
            ? BACK
            : i > targetActive
              ? FWD
              : 0
          : i === targetActive
            ? 0
            : i < targetActive
              ? -18
              : -14;
        const lift = i === targetActive ? (isHover ? LIFT : 6) : 0;
        HL.tset(sh.a, th, now, delay);
        HL.tset(sh.z, lift, now, delay);
        const bright = i === targetActive;
        sh.face.classList.toggle('hi', bright);
        sh.tab.classList.toggle('hi', bright);
        sh.head.classList.toggle('hi', bright);
        for (let k = 0; k < N; k++) {
          sh.dots[k].setAttribute('class', k <= i ? (bright && k === i ? 'dot' : 'dot m') : 'dot off');
        }
        if (immediate) drawSheet(i, th, lift);
      });
      if (!immediate) loop.wake();
    };

    applyVisuals(selectedRef.current, false, true);

    bag.add(
      HL.pointer(stage, {
        move: (p) => {
          const idx = hit(p);
          if (idx === act) return;
          act = idx;
          setHoveredIdx(idx >= 0 ? idx : null);
          applyVisuals(idx, idx >= 0);
        },
        down: (p) => {
          const idx = hit(p);
          if (idx >= 0) {
            onSelectRef.current(SHEETS[idx].key);
            applyVisuals(idx, true);
          }
        },
        leave: () => {
          act = -1;
          setHoveredIdx(null);
          applyVisuals(-1, false);
        },
      }),
    );

    controllerRef.current = {
      setSelected: (idx: number) => {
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
    controllerRef.current?.setSelected(selectedIdx);
  }, [selectedIdx]);

  const effectiveIdx = hoveredIdx !== null ? hoveredIdx : selectedIdx;

  return (
    <div className="rounded-card border border-rule bg-surface p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-mono text-muted">mar-ledger</span>
        <span className="font-mono font-medium text-accent tabular-nums" aria-live="polite">
          sheet {SHEETS[effectiveIdx].code}
        </span>
      </div>

      <div
        ref={stageRef}
        className="w-full max-w-full cursor-pointer rounded-input border border-rule bg-paper-2/40"
        style={hairlineVars}
        role="img"
        aria-label="Interactive isometric MAR ledger binder with three selectable workflow divider sheets"
      />

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1" role="group" aria-label="Ledger sheets">
          {SHEETS.map((sheet, idx) => (
            <button
              key={sheet.key}
              type="button"
              onClick={() => onSelectTab(sheet.key)}
              aria-label={`Open ${sheet.label} sheet`}
              aria-pressed={effectiveIdx === idx}
              className={`rounded-input px-2 py-1 font-mono text-[11px] tabular-nums transition-colors duration-micro ${
                effectiveIdx === idx
                  ? 'bg-accent text-accent-ink font-medium'
                  : 'bg-paper-2 text-muted border border-rule hover:text-ink'
              }`}
            >
              {sheet.code}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => controllerRef.current?.toggleTour()}
          aria-pressed={touring}
          className="rounded-input border border-rule bg-paper-2 px-2 py-1 font-mono text-[11px] text-ink hover:bg-paper-3 transition-colors duration-micro whitespace-nowrap"
        >
          {touring ? 'Stop' : 'Tour'}
        </button>
      </div>
    </div>
  );
};

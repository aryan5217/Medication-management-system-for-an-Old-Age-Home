import React, { useEffect, useRef, useState } from 'react';
import HL from '../lib/hairline-kernel.js';

const W = 88;
const D = 50;
const H = 10;
const WT = 2.6;
const X0 = -4;
const X1 = W + 4;
const Y0 = -4;
const Y1 = D + 4;
const WELLS = [
  [14, 10, 38, 40],
  [50, 10, 74, 40],
] as const;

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

export const HairlineEmptyTray: React.FC = () => {
  const stageRef = useRef<HTMLDivElement>(null);
  const [readout, setReadout] = useState('rest');

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const bag = HL.disposer();
    HL.inject(document);

    stage.setAttribute('data-hairline', 'empty-tray');
    const svg = HL.mk('svg', { viewBox: '0 0 400 320', 'aria-hidden': 'true' }, stage);

    const C = HL.Cam(45, 0.5, 2.02);
    HL.fit(
      C,
      [
        [X0, Y0, 0],
        [X1, Y1, 0],
        [X1, Y0, 0],
        [X0, Y1, 0],
        [X0, Y0, H + 6],
      ],
      200,
      166,
    );
    const P = HL.proj(C);
    const front = HL.facing(C);

    const outer = HL.rrect(X0, Y0, X1, Y1, 7, 6);
    const inner = HL.rrect(X0 + WT, Y0 + WT, X1 - WT, Y1 - WT, 4.4, 6);
    const g = HL.mk('g', {}, svg);
    HL.reflect(svg, g, P, front, outer, 0, 10);

    HL.mk(
      'path',
      { d: HL.poly(HL.hull(HL.ringAt(P, outer, 0).concat(HL.ringAt(P, outer, H)))), class: 'sil' },
      g,
    );
    HL.mk('path', { d: HL.poly(HL.ringAt(P, inner, H)), class: 'nf' }, g);
    HL.mk('path', { d: HL.open(HL.ringAt(P, HL.run(inner, (q) => !front(q)), 2)), class: 'nf lo' }, g);

    const wells = WELLS.map(([wx0, wy0, wx1, wy1], i) => {
      const [wRing, wInner] = HL.rings(wx0, wy0, wx1, wy1, 6, 1.5);
      const wSolid = HL.solid(g);
      const mark = HL.mk('circle', { r: 1.2, class: 'dot off' }, g);
      return {
        i,
        wx0,
        wx1,
        wy0,
        wy1,
        wRing,
        wInner,
        wSolid,
        mark,
        z: HL.tween(i === 0 ? 1.5 : 3),
        last: NaN,
      };
    });

    const iF = LR(HL.ringAt(P, HL.run(inner, front), H));
    const oT = LR(HL.ringAt(P, HL.run(outer, front), H));
    const oB = LR(HL.ringAt(P, HL.run(outer, front), 0));
    HL.mk('path', { d: HL.poly([...iF, oT[oT.length - 1], ...oB.slice().reverse(), oT[0]]), class: 'fo' }, g);
    HL.mk('path', { d: HL.open(oT), class: 'nf lo' }, g);
    const lip = HL.mk('path', { d: HL.open(iF), class: 'nf hi' }, g);
    HL.mk('path', { d: HL.open([oT[0], ...oB, oT[oT.length - 1]]), class: 'nf sil' }, g);

    const mid = (i: number) => P((WELLS[i][0] + WELLS[i][2]) / 2, D / 2, 3);
    const c0 = mid(0);
    const c1 = mid(1);
    const dv = [c1[0] - c0[0], c1[1] - c0[1]];
    const py0 = P(0, 0, 0);
    const py1 = P(0, 1, 0);
    const ey = [py1[0] - py0[0], py1[1] - py0[1]];
    const det = dv[0] * ey[1] - dv[1] * ey[0];

    const hit = ([x, y]: number[]): number => {
      const qx = x - c0[0];
      const qy = y - c0[1];
      const s = (qx * ey[1] - qy * ey[0]) / det;
      const r = (dv[0] * qy - dv[1] * qx) / det;
      if (Math.abs(r) > 22 || s < -0.55 || s > 1.55) return -1;
      return HL.clamp(Math.round(s), 0, 1);
    };

    const drawWell = (w: (typeof wells)[number], zVal: number) => {
      if (Math.abs(zVal - w.last) < 0.01) return;
      w.last = zVal;
      HL.put(w.wSolid, HL.prism(P, front, w.wRing, w.wInner, 1.5, 3 + zVal));
      HL.place(w.mark, P((w.wx0 + w.wx1) / 2, (w.wy0 + w.wy1) / 2, 3 + zVal));
    };

    const loop = HL.register(stage, (_dt, now) => {
      let moving = false;
      for (const w of wells) {
        drawWell(w, HL.tval(w.z, now));
        if (!HL.tdone(w.z, now)) moving = true;
      }
      return moving;
    });
    bag.add(loop.unregister);

    let act = -1;
    const setActive = (a: number) => {
      if (a === act) return;
      const now = performance.now();
      const from = a >= 0 ? a : act >= 0 ? act : 0;
      act = a;
      lip.classList.toggle('hi', a < 0);
      for (const w of wells) {
        const target = a < 0 ? (w.i === 0 ? 1.5 : 3) : w.i === a ? 6.5 : 1.5;
        HL.tset(w.z, target, now, Math.abs(w.i - from) * 40);
        w.wSolid.sil.classList.toggle('hi', w.i === a);
        w.mark.setAttribute('class', w.i === a ? 'dot m' : 'dot off');
      }
      setReadout(a < 0 ? 'rest' : `well ${a + 1}: 0`);
      loop.wake();
    };

    for (const w of wells) drawWell(w, w.i === 0 ? 1.5 : 3);

    bag.add(
      HL.pointer(stage, {
        move: (p) => setActive(hit(p)),
        leave: () => setActive(-1),
      }),
    );

    bag.add(() => svg.replaceChildren());
    return bag.dispose;
  }, []);

  return (
    <div className="w-40 max-w-full flex flex-col items-center gap-1">
      <div
        ref={stageRef}
        className="w-full"
        style={hairlineVars}
        role="img"
        aria-label="Empty two-well dispensing tray showing zero active records"
      />
      <span className="font-mono text-[11px] text-muted tabular-nums" aria-live="polite">
        {readout}
      </span>
    </div>
  );
};

export interface HairlineCamera {
  [key: string]: unknown;
}

export type HairlineProjector = (x: number, y: number, z: number) => [number, number];

export interface RingSample {
  u: number;
  v: number;
  nu: number;
  nv: number;
}

export interface HairlineTween {
  [key: string]: unknown;
}

export interface HairlineDisposer {
  add: (fn: () => void) => void;
  on: (
    target: EventTarget,
    type: string,
    fn: EventListenerOrEventListenerObject,
    opts?: boolean | AddEventListenerOptions,
  ) => void;
  dispose: () => void;
}

export interface HairlineKernel {
  Cam: (azDeg: number, k: number, S: number) => HairlineCamera;
  clamp: (v: number, a: number, b: number) => number;
  facing: (C: HairlineCamera) => (sample: RingSample) => boolean;
  fit: (C: HairlineCamera, points: number[][], cx: number, cy: number) => void;
  hull: (points: number[][]) => number[][];
  open: (points: number[][]) => string;
  poly: (points: number[][]) => string;
  prism: (
    P: HairlineProjector,
    front: (sample: RingSample) => boolean,
    ring: RingSample[],
    inner: RingSample[],
    z0: number,
    z1: number,
  ) => { sil: string; crease: string };
  proj: (C: HairlineCamera) => HairlineProjector;
  ringAt: (P: HairlineProjector, ring: RingSample[], z: number) => number[][];
  rings: (x0: number, y0: number, x1: number, y1: number, r: number, b: number) => [RingSample[], RingSample[]];
  rrect: (u0: number, v0: number, u1: number, v1: number, r: number, n: number) => RingSample[];
  run: (ring: RingSample[], keep: (sample: RingSample) => boolean) => RingSample[];
  seg: (a: number[], b: number[]) => string;
  tdone: (tw: HairlineTween, now: number) => boolean;
  tset: (tw: HairlineTween, to: number, now: number, delay: number) => void;
  tval: (tw: HairlineTween, now: number) => number;
  tween: (v: number, dur?: number) => HairlineTween;
  disposer: () => HairlineDisposer;
  mk: <K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs: Record<string, string | number>,
    parent?: Element,
  ) => SVGElementTagNameMap[K];
  solid: (parent: Element) => { g: SVGGElement; sil: SVGPathElement; cr: SVGPathElement };
  put: (
    s: { g: SVGGElement; sil: SVGPathElement; cr: SVGPathElement },
    paths: { sil: string; crease: string },
  ) => void;
  place: (el: Element, point: number[]) => void;
  pointer: (
    stage: HTMLElement,
    handlers: { move?: (p: number[]) => void; down?: (p: number[]) => void; leave?: () => void },
  ) => () => void;
  reflect: (
    svg: SVGElement,
    parent: Element,
    P: HairlineProjector,
    front: (sample: RingSample) => boolean,
    ring: RingSample[],
    z0: number,
    depth: number,
  ) => void;
  register: (
    stage: HTMLElement,
    tick: (dt: number, now: number) => boolean,
  ) => { wake: () => void; unregister: () => void };
  inject: (root: Document) => void;
  tour: (
    stage: HTMLElement,
    stops: Array<[number, number] | null>,
    onStop?: (i: number) => void,
  ) => { stop: () => void };
}

declare const HL: HairlineKernel;
export default HL;

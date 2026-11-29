// The settings of a window or a door, and the closed boxes and frames its pieces are made of – plain numbers only,
// tested in test/parts.test.ts (the pieces themselves: pieces.ts).
// Coordinates of an opening: x along the wall from its left edge (seen from outside), y into the wall from its outer
// face, z up from the opening's bottom. Every piece is its own mesh, so pieces that touch keep all their faces.

export type Point = [number, number, number];
export interface Mesh {
  vertices: Point[];
  faces: number[][];
}

export type OpeningKind = 'window' | 'door';
export type PieceMaterial = 'frame' | 'glass' | 'sill' | 'leaf' | 'handle' | 'shutter';

export interface OpeningParams {
  kind: OpeningKind;
  width: number;
  height: number;
  /** height of the window's bottom above the wall's bottom (doors: 0) */
  sill: number;
  /** window: side by side sashes (1–3); door: its leaves (1–2) */
  sashes: number;
  /** window: glazing bars across and upright in each sash (0–4) */
  barsAcross: number;
  barsUpright: number;
  /** door: the side its hinges are on, seen from outside */
  hinge: 'left' | 'right';
  /** window: how its sashes open (older windows have none: casement) */
  operation?: WindowOperation;
  /** door: a glass pane in the leaf */
  glazed?: boolean;
  /** window: a roller shutter outside – its box above the window, rails beside it */
  shutter?: boolean;
  /** how far the shutter is let down, 0 (open) to 1 (closed) */
  shutterDown?: number;
  /** how far an arch rises over the top corners (0: straight; width / 2: a round arch) – height is to its crown */
  arch?: number;
  /** window: a round window (an oculus), as wide as it is high – the width is its diameter */
  round?: boolean;
}

export type WindowOperation = 'fixed' | 'casement' | 'tiltTurn' | 'sliding';
export const WINDOW_OPERATIONS: WindowOperation[] = ['casement', 'tiltTurn', 'sliding', 'fixed'];

export const DEFAULT_WINDOW: OpeningParams = {
  kind: 'window',
  width: 1.2,
  height: 1.3,
  sill: 0.9,
  sashes: 2,
  barsAcross: 0,
  barsUpright: 0,
  hinge: 'left',
  operation: 'tiltTurn',
  glazed: false,
  shutter: false,
  shutterDown: 0,
  arch: 0,
};
export const DEFAULT_DOOR: OpeningParams = { ...DEFAULT_WINDOW, kind: 'door', width: 0.885, height: 2.01, sill: 0, sashes: 1 };

export interface Piece {
  name: string;
  material: PieceMaterial;
  mesh: Mesh;
}

/** faces of a box from [x0, y0, z0] to [x1, y1, z1], facing out */
export const boxMesh = ([x0, y0, z0]: Point, [x1, y1, z1]: Point): Mesh => ({
  vertices: [
    [x0, y0, z0],
    [x1, y0, z0],
    [x1, y1, z0],
    [x0, y1, z0],
    [x0, y0, z1],
    [x1, y0, z1],
    [x1, y1, z1],
    [x0, y1, z1],
  ],
  faces: [
    [0, 3, 2, 1],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ],
});

/**
 * A rectangular frame lying in x–z: outer corner (x0, z0) to (x1, z1), its bars `bar` wide, from y0 to y1 deep – one
 * closed ring with mitred corners.
 */
export const frameMesh = (x0: number, z0: number, x1: number, z1: number, bar: number, y0: number, y1: number): Mesh => {
  const outer: [number, number][] = [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
  ];
  const inner: [number, number][] = [
    [x0 + bar, z0 + bar],
    [x1 - bar, z0 + bar],
    [x1 - bar, z1 - bar],
    [x0 + bar, z1 - bar],
  ];
  // corners: outer front 0–3, inner front 4–7, outer back 8–11, inner back 12–15
  const vertices: Point[] = [...outer, ...inner].map(([x, z]) => [x, y0, z]);
  vertices.push(...[...outer, ...inner].map(([x, z]): Point => [x, y1, z]));
  const faces: number[][] = [];
  for (let side = 0; side < 4; side++) {
    const next = (side + 1) % 4;
    faces.push([side, next, 4 + next, 4 + side]); // front (y0, facing −y)
    faces.push([8 + side, 12 + side, 12 + next, 8 + next]); // back
    faces.push([side, 8 + side, 8 + next, next]); // outside
    faces.push([4 + side, 4 + next, 12 + next, 12 + side]); // inside of the ring
  }
  return { vertices, faces };
};

/** how many straight pieces an arch is made of */
export const ARCH_SEGMENTS = 12;

/** the arch's rise that is built: at most a half circle, leaving room for the sashes or the leaf below it */
export const archRise = (params: OpeningParams) =>
  isRound(params) ? 0 : Math.max(0, Math.min(params.arch ?? 0, params.width / 2, params.height - 0.4));

/** how many straight pieces a round window is made of */
export const ROUND_SEGMENTS = 24;

export const isRound = (params: OpeningParams) => params.kind === 'window' && !!params.round;

/** the settings as they are built: a round window is as high as it is wide */
export const normalized = <T extends OpeningParams>(params: T): T => (isRound(params) ? { ...params, height: params.width } : params);

/**
 * The opening's outline in x–z, counter-clockwise: a rectangle, one under an arch (from its bottom left corner), or a
 * circle inside the square of the width (from its bottom).
 */
export const openingOutline = (params: OpeningParams): [number, number][] => {
  if (!isRound(params)) {
    return outlineOf(params.width, params.height, archRise(params));
  }
  const radius = params.width / 2;
  return Array.from({ length: ROUND_SEGMENTS }, (_, index): [number, number] => {
    const angle = -Math.PI / 2 + (2 * Math.PI * index) / ROUND_SEGMENTS;
    return [radius + radius * Math.cos(angle), radius + radius * Math.sin(angle)];
  });
};

/**
 * The opening's outline in x–z, counter-clockwise from the bottom left: a rectangle, its top an arc through both top
 * corners rising `arch` in the middle (width / 2: a round arch).
 */
export const outlineOf = (width: number, height: number, arch: number): [number, number][] => {
  if (arch < 1e-6) {
    return [
      [0, 0],
      [width, 0],
      [width, height],
      [0, height],
    ];
  }
  const springing = height - arch;
  const radius = (width * width) / 4 / (2 * arch) + arch / 2;
  const [centreX, centreZ] = [width / 2, height - radius];
  const half = Math.asin(Math.min(1, width / 2 / radius));
  const arc: [number, number][] = [];
  for (let index = 0; index <= ARCH_SEGMENTS; index++) {
    const angle = Math.PI / 2 - half + (2 * half * index) / ARCH_SEGMENTS;
    arc.push([centreX + radius * Math.cos(angle), centreZ + radius * Math.sin(angle)]);
  }
  // the arc's ends land on the springing line exactly
  arc[0] = [width, springing];
  arc[ARCH_SEGMENTS] = [0, springing];
  return [[0, 0], [width, 0], ...arc];
};

/** a convex outline (counter-clockwise in x–z) moved inwards by `distance` on every side */
export const insetOutline = (outline: [number, number][], distance: number): [number, number][] =>
  outline.map((point, index) => {
    const previous = outline[(index + outline.length - 1) % outline.length];
    const next = outline[(index + 1) % outline.length];
    // each side's inward normal (left of its direction), the corner moved along both
    const normal = ([x0, z0]: [number, number], [x1, z1]: [number, number]) => {
      const length = Math.hypot(x1 - x0, z1 - z0);
      return [-(z1 - z0) / length, (x1 - x0) / length];
    };
    const [a, b] = [normal(previous, point), normal(point, next)];
    const sum = [a[0] + b[0], a[1] + b[1]];
    const scale = distance / (1 + a[0] * b[0] + a[1] * b[1]);
    return [point[0] + sum[0] * scale, point[1] + sum[1] * scale];
  });

/** an upright prism: a convex outline in x–z (counter-clockwise) from y0 to y1, facing out */
export const prismMesh = (outline: [number, number][], y0: number, y1: number): Mesh => {
  const count = outline.length;
  const vertices: Point[] = [...outline.map(([x, z]): Point => [x, y0, z]), ...outline.map(([x, z]): Point => [x, y1, z])];
  const faces: number[][] = [outline.map((_, index) => index), outline.map((_, index) => count + index).reverse()];
  for (let index = 0; index < count; index++) {
    const next = (index + 1) % count;
    faces.push([index, count + index, count + next, next]);
  }
  return { vertices, faces };
};

/** a frame round a convex outline (counter-clockwise in x–z), its bars `bar` wide, from y0 to y1 – one closed ring */
export const ringMesh = (outline: [number, number][], bar: number, y0: number, y1: number): Mesh => {
  const inner = insetOutline(outline, bar);
  const count = outline.length;
  // corners: outer front, inner front, outer back, inner back – `count` each
  const vertices: Point[] = [...outline, ...inner].map(([x, z]): Point => [x, y0, z]);
  vertices.push(...[...outline, ...inner].map(([x, z]): Point => [x, y1, z]));
  const faces: number[][] = [];
  for (let side = 0; side < count; side++) {
    const next = (side + 1) % count;
    faces.push([side, next, count + next, count + side]);
    faces.push([2 * count + side, 3 * count + side, 3 * count + next, 2 * count + next]);
    faces.push([side, 2 * count + side, 2 * count + next, next]);
    faces.push([count + side, count + next, 3 * count + next, 3 * count + side]);
  }
  return { vertices, faces };
};

/** the part of a convex outline (counter-clockwise in x–z) between x0 and x1 */
export const clipOutline = (outline: [number, number][], x0: number, x1: number) => {
  const clip = (points: [number, number][], inside: (x: number) => boolean, edge: number) =>
    points.flatMap((point, index): [number, number][] => {
      const next = points[(index + 1) % points.length];
      const [here, there] = [inside(point[0]), inside(next[0])];
      const crossing = (): [number, number] => [edge, point[1] + ((next[1] - point[1]) * (edge - point[0])) / (next[0] - point[0])];
      if (here) {
        return there ? [point] : [point, crossing()];
      }
      return there ? [crossing()] : [];
    });
  const left = clip(outline, (x) => x >= x0 - 1e-12, x0);
  return clip(left, (x) => x <= x1 + 1e-12, x1).filter(
    (point, index, all) => Math.hypot(point[0] - all[(index + 1) % all.length][0], point[1] - all[(index + 1) % all.length][1]) > 1e-9,
  );
};

/**
 * A door frame round an arched outline (counter-clockwise from the bottom left, as outlineOf makes it): jambs and the
 * arched head in one piece, `bar` wide, open at the floor, from y0 to y1.
 */
export const archFrameMesh = (outline: [number, number][], bar: number, y0: number, y1: number): Mesh => {
  // from the bottom right up over the arch down to the bottom left; the inner line ends on the floor too
  const outer = [...outline.slice(1), outline[0]];
  const inner = insetOutline(outline, bar);
  const innerLine = [...inner.slice(1), inner[0]].map(([x, z], index, all): [number, number] =>
    index === 0 || index === all.length - 1 ? [x, 0] : [x, z],
  );
  const count = outer.length;
  // corners: outer front, inner front, outer back, inner back – `count` each
  const vertices: Point[] = [...outer, ...innerLine].map(([x, z]): Point => [x, y0, z]);
  vertices.push(...[...outer, ...innerLine].map(([x, z]): Point => [x, y1, z]));
  const faces: number[][] = [];
  for (let side = 0; side + 1 < count; side++) {
    const next = side + 1;
    faces.push([side, next, count + next, count + side]);
    faces.push([2 * count + side, 3 * count + side, 3 * count + next, 2 * count + next]);
    faces.push([side, 2 * count + side, 2 * count + next, next]);
    faces.push([count + side, count + next, 3 * count + next, 3 * count + side]);
  }
  // the two ends standing on the floor
  for (const end of [0, count - 1]) {
    const face = [end, count + end, 3 * count + end, 2 * count + end];
    faces.push(end === 0 ? face : face.reverse());
  }
  return { vertices, faces };
};

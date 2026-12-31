// Reading an ASCII DXF drawing into straight segments and triangles: lines, polylines (with arcs from their bulges), circles, arcs,
// ellipses and splines, faces, meshes, filled areas and texts, each with its layer, the blocks with where they are inserted, and the drawing's unit. Plain
// text only – checked in scripts/checks/dxf.check.mts.
// shortcut: solids (3DSOLID, in a closed format) are counted as left out – read them when drawings need them.
// shortcut: a hatch's pattern becomes a lighter tone, not its strokes – draw them when a plan must show them.
import { hatchRegions, type Region } from './dxfHatch.ts';

export type Point3 = [number, number, number];

export interface DxfSegment {
  start: Point3;
  end: Point3;
  layer: string;
}

/** a block placed in the drawing (or in another block): scaled, turned about z (degrees), then put into its plane at `at` */
export interface DxfInsert {
  block: string;
  at: Point3;
  scale: Point3;
  rotation: number;
  /** what its plane faces, where that is not up: (0, 0, −1) for a mirrored one */
  up?: Point3;
  layer: string;
}

/** faces that belong together: one mesh of the drawing, or the loose faces of a layer */
export interface DxfMesh {
  layer: string;
  /** three corners per triangle */
  corners: Point3[];
  /** #rrggbb per triangle – null where the drawing leaves it black or white, as the background asks */
  colors: (string | null)[];
}

/** the filled areas of a layer, in the drawing's axes */
export interface DxfFill {
  layer: string;
  areas: (Region & { color: string })[];
}

/** lines of text in a plane: placed like a block (see DxfInsert), `across` 0 … 1 from their left to their right end */
export interface DxfText {
  lines: string[];
  /** of a capital letter */
  height: number;
  across: number;
  /** how high the first line stands above `at`, and how far down each further one follows */
  first: number;
  pitch: number;
  at: Point3;
  scale: Point3;
  rotation: number;
  up?: Point3;
  layer: string;
  color: string | null;
}

export interface DxfLayer {
  color: string | null;
  /** switched off or frozen */
  isHidden: boolean;
}

/** a block's lines, meshes, filled areas, texts and inserts, measured from its base point */
export interface DxfBlock {
  base: Point3;
  segments: DxfSegment[];
  meshes: DxfMesh[];
  fills: DxfFill[];
  texts: DxfText[];
  inserts: DxfInsert[];
}

export interface DxfDrawing {
  segments: DxfSegment[];
  meshes: DxfMesh[];
  fills: DxfFill[];
  texts: DxfText[];
  inserts: DxfInsert[];
  /** the blocks by name – only those with something in them */
  blocks: Record<string, DxfBlock>;
  /** by name in lower case – the drawing's own names may differ in that */
  layers: Map<string, DxfLayer>;
  /** metres per drawing unit – null when the file does not say */
  unit: number | null;
  /** entity types that were left out, with how many of each */
  skipped: Record<string, number>;
}

/** $INSUNITS codes → metres */
const UNITS: Record<number, number> = {
  1: 0.0254,
  2: 0.3048,
  3: 1609.344,
  4: 0.001,
  5: 0.01,
  6: 1,
  7: 1000,
  8: 0.0254e-6,
  9: 0.0254e-3,
  10: 0.9144,
  14: 0.1,
};

/** more copies than this in one INSERT's rows and columns come from a broken file */
const MAX_COPIES = 10_000;
/** the same for the points of one grid – the format itself allows 256 × 256, smoothed ones a little more */
const MAX_GRID = 1_000_000;

const cross = ([ax, ay, az]: Point3, [bx, by, bz]: Point3): Point3 => [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
const normalized = (way: Point3) => way.map((part) => part / Math.hypot(...way)) as Point3;

/** the x, y and z axis of the plane that faces `up`, by DXF's own rule ("arbitrary axis algorithm") */
export const planeAxes = (up: Point3): [Point3, Point3, Point3] => {
  const z = normalized(up);
  const x = normalized(cross(Math.abs(z[0]) < 1 / 64 && Math.abs(z[1]) < 1 / 64 ? [0, 1, 0] : [0, 0, 1], z));
  return [x, cross(z, x), z];
};

/** a point given in the plane that faces `up`, in the drawing's own axes */
const fromPlane = (point: Point3, up?: Point3): Point3 => {
  if (!up) {
    return point;
  }
  const axes = planeAxes(up);
  return [0, 1, 2].map((part) => axes.reduce((sum, axis, k) => sum + axis[part] * point[k], 0)) as Point3;
};

/** filled black or white, as the background asks: seen on both */
const FILL_COLOR = '#808080';
/** more corners than this in all filled areas together make the app slow */
const MAX_FILL_CORNERS = 100_000;

const hex = (parts: number[]) => `#${parts.map((part) => Math.round(part).toString(16).padStart(2, '0')).join('')}`;

/** a colour of AutoCAD's numbered palette (1 … 255) – null for 7, which is black or white, and for no colour */
export const paletteColor = (index: number): string | null => {
  const plain = ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', null, '#808080', '#c0c0c0'];
  if (index >= 1 && index <= 9) {
    return plain[index - 1];
  }
  if (index >= 250 && index <= 255) {
    const grey = [51, 91, 132, 173, 214, 255][index - 250];
    return hex([grey, grey, grey]);
  }
  if (!(index >= 10 && index < 250)) {
    return null;
  }
  // 24 hues, each in 5 shades from bright to dark, every other one half as strong
  const hue = Math.floor(index / 10 - 1) / 4;
  const bright = [255, 165, 127, 76, 38][Math.floor((index % 10) / 2)];
  const strength = index % 2 ? 0.5 : 1;
  return hex(
    [5, 3, 1].map((shift) => {
      const turned = (shift + hue) % 6;
      return bright * (1 - strength * Math.max(0, Math.min(turned, 4 - turned, 1)));
    }),
  );
};

/** segments for a full circle – as the app draws circles */
const CIRCLE_SEGMENTS = 24;

/** points along an arc about `centre` from angle `from` by `sweep` (radians, positive = counter-clockwise) */
export const arcPoints = (centre: Point3, radius: number, from: number, sweep: number): Point3[] => {
  const count = Math.max(2, Math.ceil((CIRCLE_SEGMENTS * Math.abs(sweep)) / (2 * Math.PI)));
  return Array.from({ length: count + 1 }, (_, index) => {
    const angle = from + (sweep * index) / count;
    return [centre[0] + radius * Math.cos(angle), centre[1] + radius * Math.sin(angle), centre[2]];
  });
};

/** the arc a polyline's bulge (tan of a quarter of its angle, positive = counter-clockwise) puts between two points */
export const bulgePoints = (start: Point3, end: Point3, bulge: number): Point3[] => {
  const [dx, dy] = [end[0] - start[0], end[1] - start[1]];
  const chord = Math.hypot(dx, dy);
  if (Math.abs(bulge) < 1e-9 || chord < 1e-12) {
    return [start, end];
  }
  const sagitta = (bulge * chord) / 2;
  const radius = (chord * chord) / 4 / (2 * sagitta) + sagitta / 2;
  // from the chord's middle along its left normal to the centre
  const away = radius - sagitta;
  const centre: Point3 = [(start[0] + end[0]) / 2 - (dy / chord) * away, (start[1] + end[1]) / 2 + (dx / chord) * away, start[2]];
  const from = Math.atan2(start[1] - centre[1], start[0] - centre[0]);
  const points = arcPoints(centre, Math.abs(radius), from, 4 * Math.atan(bulge));
  // exactly the given ends, not a rounding off them
  points[0] = start;
  points[points.length - 1] = end;
  return points;
};

/** more cannot be a drawing's curve, only a broken file */
const MAX_DEGREE = 20;

/**
 * Points along a B-spline of any degree, with weights a NURBS curve: more where it bends more, as many as an arc of the
 * same turn has. null when the numbers do not make a curve.
 */
export const splinePoints = (degree: number, knots: number[], corners: Point3[], weights: number[] = []): Point3[] | null => {
  const isWhole =
    Number.isInteger(degree) &&
    degree >= 1 &&
    degree <= MAX_DEGREE &&
    corners.length > degree &&
    knots.length === corners.length + degree + 1 &&
    knots.every((knot, at) => Number.isFinite(knot) && (!at || knot >= knots[at - 1])) &&
    [...corners.flat(), ...weights].every(Number.isFinite);
  if (!isWhole) {
    return null;
  }
  // x, y and z times the weight, and the weight: de Boor's algorithm on them gives rational curves too
  const weighted = corners.map((corner, at) => {
    const weight = weights.length === corners.length ? weights[at] : 1;
    return [...corner.map((part) => part * weight), weight];
  });
  /** the curve at `t`, which lies between the knots `span` and `span` + 1 */
  const at = (t: number, span: number): Point3 => {
    const near = weighted.slice(span - degree, span + 1);
    for (let round = 1; round <= degree; round++) {
      for (let k = degree; k >= round; k--) {
        const low = knots[k + span - degree];
        const share = (t - low) / (knots[k + 1 + span - round] - low);
        near[k] = near[k].map((part, axis) => near[k - 1][axis] * (1 - share) + part * share);
      }
    }
    const [x, y, z, weight] = near[degree];
    return [x / weight, y / weight, z / weight];
  };
  const points: Point3[] = [];
  for (let span = degree; span < corners.length; span++) {
    const [from, to] = [knots[span], knots[span + 1]];
    if (to <= from) {
      continue;
    }
    const along = (count: number) => Array.from({ length: count + 1 }, (_, index) => at(from + ((to - from) * index) / count, span));
    let turn = 0;
    let before: number[] | null = null;
    const fine = degree === 1 ? [] : along(CIRCLE_SEGMENTS);
    for (let index = 1; index < fine.length; index++) {
      const step = fine[index].map((part, axis) => part - fine[index - 1][axis]);
      const length = Math.hypot(...step);
      if (length > 0) {
        const way = step.map((part) => part / length);
        turn += before
          ? Math.acos(
              Math.max(
                -1,
                Math.min(
                  1,
                  way.reduce((sum, part, axis) => sum + part * before![axis], 0),
                ),
              ),
            )
          : 0;
        before = way;
      }
    }
    points.push(...along(Math.max(1, Math.ceil((CIRCLE_SEGMENTS * turn) / (2 * Math.PI) - 1e-6))).slice(points.length ? 1 : 0));
  }
  return points.length > 1 && points.flat().every(Number.isFinite) ? points : null;
};

/** the faces of a POLYLINE that is a grid of `rows` × `columns` points, closed in one direction or both, as numbers of its points */
const gridFaces = (rows: number, columns: number, closedRows: boolean, closedColumns: boolean) => {
  const faces: number[][] = [];
  for (let row = 0; row < rows - (closedRows ? 0 : 1); row++) {
    for (let column = 0; column < columns - (closedColumns ? 0 : 1); column++) {
      const [below, beside] = [(row + 1) % rows, (column + 1) % columns];
      faces.push([row * columns + column, below * columns + column, below * columns + beside, row * columns + beside]);
    }
  }
  return faces;
};

/** a smooth curve through some points, for splines that give only these */
const throughPoints = (points: Point3[]) => {
  const last = points.length - 1;
  const handle = (at: number, way: number) =>
    points[at].map((part, axis) => part + (way * (points[Math.min(last, at + 1)][axis] - points[Math.max(0, at - 1)][axis])) / 6) as Point3;
  const corners = points.flatMap((point, at) => [...(at ? [handle(at, -1)] : []), point, ...(at < last ? [handle(at, 1)] : [])]);
  const knots = [0, ...points.flatMap((_, at) => [at, at, at]), last];
  return splinePoints(3, knots, corners);
};

/** the file's text: UTF-8 since AutoCAD 2007, before in the code page the file names */
export const decodeDxf = (bytes: ArrayBuffer): string => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    const page = /\$DWGCODEPAGE\s+3\s+ANSI_(\d+)/i.exec(new TextDecoder('latin1').decode(bytes.slice(0, 20_000)))?.[1] ?? '1252';
    const asian: Record<string, string> = { 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5' };
    try {
      return new TextDecoder(asian[page] ?? `windows-${page}`).decode(bytes);
    } catch {
      return new TextDecoder('windows-1252').decode(bytes);
    }
  }
};

/** signs that CAD programs write in codes: %%c for a diameter, \U+00B2 for ² */
const withSigns = (text: string) =>
  text
    .replace(/\\U\+([0-9a-f]{4})/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)))
    .replace(/%%(\d{3}|[a-z%])/gi, (_, code: string) =>
      /\d/.test(code) ? String.fromCharCode(Number(code)) : ({ d: '°', c: 'Ø', p: '±', '%': '%' }[code.toLowerCase()] ?? ''),
    );

/** the lines of an MTEXT without what it says of fonts, colours and sizes: {\fArial|b1;Room}\P12 m² */
export const mtextLines = (text: string): string[] =>
  text
    .replace(
      /\\U\+[0-9A-Fa-f]{4}|\\S([^;]*);|\\[fFHWQTACcp][^;\\]*;|\\([PNX])|\\([\\{}~])|\\[LlOoKk]|\^([IJ])|[{}]/g,
      (all, stacked?: string, isBreak?: string, sign?: string, control?: string) => {
        if (all.startsWith('\\U')) {
          return all;
        }
        if (stacked !== undefined) {
          return stacked.replace(/[#^]/, '/');
        }
        return isBreak || control === 'J' ? '\n' : control || sign === '~' ? ' ' : (sign ?? '');
      },
    )
    .split('\n')
    .map((line) => withSigns(line).trimEnd());

/** a letter is about this wide, in heights of a capital – to break lines where the drawing does */
const LETTER_WIDTH = 0.75;
/** breaks lines between words so that they stay within `most` letters */
const wrapped = (lines: string[], most: number) =>
  lines.flatMap((line) => {
    const made = [''];
    for (const word of line.split(' ')) {
      const last = made[made.length - 1];
      if (last && last.length + 1 + word.length > most) {
        made.push(word);
      } else {
        made[made.length - 1] = last ? `${last} ${word}` : word;
      }
    }
    return made;
  });

/** the file as [code, value] pairs */
const pairsOf = (text: string): [number, string][] => {
  const lines = text.split(/\r?\n/);
  const pairs: [number, string][] = [];
  for (let index = 0; index + 1 < lines.length; index += 2) {
    const code = Number(lines[index].trim());
    if (!Number.isInteger(code)) {
      throw new Error('not a DXF drawing'); // i18n-ignore – the caller shows its own message
    }
    // a long text comes in pieces (3, then 1): the space at the end of one belongs to it
    pairs.push([code, code === 1 || code === 3 ? lines[index + 1] : lines[index + 1].trim()]);
  }
  return pairs;
};

export const parseDxf = (text: string): DxfDrawing => {
  const pairs = pairsOf(text);
  const emptyBlock = (base: Point3): DxfBlock => ({ base, segments: [], meshes: [], fills: [], texts: [], inserts: [] });
  const top = emptyBlock([0, 0, 0]);
  const isEmpty = ({ segments, meshes, fills, texts, inserts }: DxfBlock) =>
    ![segments, meshes, fills, texts, inserts].some((list) => list.length);
  const blocks: Record<string, DxfBlock> = {};
  const layers = new Map<string, DxfLayer>();
  const skipped: Record<string, number> = {};
  /** whether to read what lies on the sheet around the model (frame, title block) instead of the model */
  let isSheet = false;
  /** where entities go: the drawing, or the block being read */
  let target: DxfBlock | null = null;
  let unit: number | null = null;

  // $INSUNITS in the header
  const units = pairs.findIndex(([code, value]) => code === 9 && value === '$INSUNITS');
  if (units >= 0 && pairs[units + 1]?.[0] === 70) {
    unit = UNITS[Number(pairs[units + 1][1])] ?? null;
  }

  const line = (flat: Point3[], layer: string, up?: Point3) => {
    const points = flat.map((point) => fromPlane(point, up));
    for (let index = 0; index + 1 < points.length; index++) {
      const [start, end] = [points[index], points[index + 1]];
      if (Math.hypot(end[0] - start[0], end[1] - start[1], end[2] - start[2]) > 1e-9) {
        target?.segments.push({ start, end, layer });
      }
    }
  };

  /** faces of one colour into `mesh`, as triangles */
  const addFaces = (mesh: DxfMesh, faces: (Point3 | undefined)[][], color: string | null) => {
    for (const face of faces) {
      const corners = face.filter((corner) => corner?.every(Number.isFinite)) as Point3[];
      if (corners.length === face.length) {
        for (let index = 2; index < corners.length; index++) {
          mesh.corners.push(corners[0], corners[index - 1], corners[index]);
          mesh.colors.push(color);
        }
      }
    }
  };
  /** the loose faces (3DFACE) of each layer, in the drawing or the block being read */
  let loose = new Map<string, DxfMesh>();

  let fillCorners = 0;
  /** areas given in the plane that faces `up`; false when there are none or too many */
  const addFill = (regions: Region[], layer: string, color: string, up?: Point3) => {
    const corners = regions.reduce((sum, { outer, holes }) => sum + outer.length + holes.flat().length, 0);
    if (!target || !corners || fillCorners + corners > MAX_FILL_CORNERS) {
      return false;
    }
    fillCorners += corners;
    let fill = target.fills.find((one) => one.layer === layer);
    if (!fill) {
      target.fills.push((fill = { layer, areas: [] }));
    }
    const placed = (ring: Point3[]) => ring.map((corner) => fromPlane(corner, up));
    fill.areas.push(...regions.map(({ outer, holes }) => ({ outer: placed(outer), holes: holes.map(placed), color })));
    return true;
  };

  /** an old-style POLYLINE being collected from its VERTEX entities */
  let polyline: {
    layer: string;
    color: string | null;
    up?: Point3;
    closed: boolean;
    points: Point3[];
    bulges: number[];
    faces?: number[][];
  } | null = null;
  const finishPolyline = () => {
    if (polyline?.faces) {
      const { layer, points, faces, color } = polyline;
      const mesh: DxfMesh = { layer, corners: [], colors: [] };
      addFaces(
        mesh,
        faces.map((face) => face.map((corner) => points[corner])),
        color,
      );
      if (mesh.corners.length) {
        target?.meshes.push(mesh);
      }
    } else if (polyline) {
      const { points, bulges, closed, layer, up } = polyline;
      const corners = closed ? [...points, points[0]] : points;
      line(
        corners.slice(0, -1).flatMap((point, at) => bulgePoints(point, corners[at + 1], bulges[at] ?? 0).slice(at ? 1 : 0)),
        layer,
        up,
      );
    }
    polyline = null;
  };
  /** `share`: 0 = the top of the text lies at its point, 0.5 its middle, 1 its last line, null its first */
  const addText = (words: Omit<DxfText, 'first'>, share: number | null) => {
    const { lines, height, pitch } = words;
    if (height > 0 && lines.some((row) => row.trim()) && [...words.at, words.rotation, height].every(Number.isFinite)) {
      target?.texts.push({ ...words, first: share === null ? 0 : share * (height + (lines.length - 1) * pitch) - height });
    }
  };
  /** the entities of a section, each starting with a 0 pair – in BLOCKS, between BLOCK and ENDBLK */
  const readSection = (name: string) => {
    const begin = pairs.findIndex(([code, value], at) => code === 2 && value === name && pairs[at - 1]?.[1] === 'SECTION');
    if (begin >= 0) {
      readEntities(begin + 1);
    }
  };
  const readEntities = (first: number) => {
    let index = first;
    while (index < pairs.length) {
      const type = pairs[index][1];
      if (type === 'ENDSEC') {
        break;
      }
      // this entity's pairs
      let next = index + 1;
      while (next < pairs.length && pairs[next][0] !== 0) {
        next++;
      }
      const body = pairs.slice(index + 1, next);
      index = next;
      const number = (code: number, fallback = 0) => {
        const found = body.find(([c]) => c === code);
        return found ? Number(found[1]) : fallback;
      };
      const numbers = (code: number) => body.filter(([c]) => c === code).map(([, value]) => Number(value));
      /** the points whose x has `code`; y and z follow with codes 10 and 20 higher */
      const pointsAt = (code: number) => {
        const points: Point3[] = [];
        for (const [c, value] of body) {
          if (c === code) {
            points.push([Number(value), 0, 0]);
          } else if (points.length && (c === code + 10 || c === code + 20)) {
            points[points.length - 1][c === code + 10 ? 1 : 2] = Number(value);
          }
        }
        return points;
      };
      const layer = body.find(([code]) => code === 8)?.[1] ?? '0';
      // a polyline's points go with it, whether they say so or not; what blocks hold goes where they are placed
      const isElsewhere = target === top && type !== 'VERTEX' && type !== 'SEQEND' && (number(67) === 1) !== isSheet;
      if (isElsewhere && !isSheet) {
        skipped.PAPERSPACE = (skipped.PAPERSPACE ?? 0) + 1;
      }
      // 60: there, but not to be seen – as the other shapes of a dynamic block
      if (isElsewhere || number(60) === 1) {
        if (type === 'POLYLINE') {
          finishPolyline();
        }
        continue;
      }
      /** its own colour: any (420), one of the palette (62) or its layer's; 0 is that of the block around it */
      const colorOf = () => {
        const [mixed, numbered] = [number(420, -1), number(62, 256)];
        if (mixed >= 0) {
          return hex([(mixed >> 16) & 255, (mixed >> 8) & 255, mixed & 255]);
        }
        return numbered === 256 ? (layers.get(layer.toLowerCase())?.color ?? null) : paletteColor(Math.abs(numbered));
      };
      const facing: Point3 = [number(210), number(220), number(230, 1)];
      const isTurned = facing.every(Number.isFinite) && facing.some(Boolean) && (facing[0] !== 0 || facing[1] !== 0 || facing[2] < 0);
      /** what the plane of a flat entity faces, where that is not up */
      const up = isTurned ? facing : undefined;
      switch (type) {
        case 'LAYER':
          layers.set((body.find(([code]) => code === 2)?.[1] ?? '').toLowerCase(), {
            color: colorOf(),
            isHidden: number(62) < 0 || (number(70) & 1) === 1,
          });
          break;
        case 'LINE':
          line(
            [
              [number(10), number(20), number(30)],
              [number(11), number(21), number(31)],
            ],
            layer,
          );
          break;
        case 'CIRCLE':
          line(arcPoints([number(10), number(20), number(30)], number(40), 0, 2 * Math.PI), layer, up);
          break;
        case 'ARC': {
          const [from, to] = [(number(50) * Math.PI) / 180, (number(51) * Math.PI) / 180];
          let sweep = to - from;
          if (sweep <= 0) {
            sweep += 2 * Math.PI;
          }
          line(arcPoints([number(10), number(20), number(30)], number(40), from, sweep), layer, up);
          break;
        }
        case 'ELLIPSE': {
          // the long half axis from the centre, the short one square to it about the drawing's upward direction
          const centre: Point3 = [number(10), number(20), number(30)];
          const [mx, my, mz] = [number(11), number(21), number(31)];
          const [ux, uy, uz] = [number(210), number(220), number(230, 1)];
          const short = [uy * mz - uz * my, uz * mx - ux * mz, ux * my - uy * mx].map((part) => part * number(40, 1));
          const from = number(41);
          let sweep = number(42, 2 * Math.PI) - from;
          if (sweep <= 0) {
            sweep += 2 * Math.PI;
          }
          line(
            arcPoints([0, 0, 0], 1, from, sweep).map(
              ([cos, sin]) => centre.map((part, axis) => part + [mx, my, mz][axis] * cos + short[axis] * sin) as Point3,
            ),
            layer,
          );
          break;
        }
        case 'SPLINE': {
          const corners = pointsAt(10);
          const through = pointsAt(11);
          const points = corners.length
            ? splinePoints(number(71, 3), numbers(40), corners, numbers(41))
            : through.length > 1
              ? throughPoints(through)
              : null;
          if (points) {
            line(points, layer);
          } else if (target) {
            skipped[type] = (skipped[type] ?? 0) + 1;
          }
          break;
        }
        case 'LWPOLYLINE': {
          // vertices: a 10 starts one, its 20 and an optional 42 (bulge) follow
          const elevation = number(38);
          const points: Point3[] = [];
          const bulges: number[] = [];
          for (const [code, value] of body) {
            if (code === 10) {
              points.push([Number(value), 0, elevation]);
              bulges.push(0);
            } else if (code === 20 && points.length) {
              points[points.length - 1][1] = Number(value);
            } else if (code === 42 && points.length) {
              bulges[bulges.length - 1] = Number(value);
            }
          }
          polyline = { layer, color: null, up, closed: (number(70) & 1) === 1, points, bulges };
          finishPolyline();
          break;
        }
        case 'POLYLINE': {
          finishPolyline();
          const flags = number(70);
          /** a grid that is smoothed also holds the points that shape it, before those that lie on it */
          const [rows, columns] = number(75) ? [number(73), number(74)] : [number(71), number(72)];
          // one in space (8) has its points in the drawing's axes
          polyline = { layer, color: colorOf(), up: flags & 8 ? undefined : up, closed: (flags & 1) === 1, points: [], bulges: [] };
          if (flags & 64) {
            // its faces follow the points
            polyline.faces = [];
          } else if (flags & 16) {
            polyline.faces = rows * columns <= MAX_GRID ? gridFaces(rows, columns, (flags & 1) === 1, (flags & 32) === 32) : [];
          }
          break;
        }
        case 'VERTEX': {
          const flags = number(70);
          if (flags & 16) {
            // shapes a smoothed line or grid, but does not lie on it
            break;
          }
          if ((flags & 192) === 128) {
            // a face of the mesh: numbers of its points from 1, negative where the edge is hidden
            const corners = [71, 72, 73, 74].map((code) => Math.abs(number(code))).filter(Boolean);
            polyline?.faces?.push(corners.map((corner) => corner - 1));
            break;
          }
          polyline?.points.push([number(10), number(20), number(30)]);
          polyline?.bulges.push(number(42));
          break;
        }
        case '3DFACE': {
          const corners = [10, 11, 12, 13].flatMap((code) => pointsAt(code).slice(0, 1));
          // a triangle says its last corner twice
          if (corners[3]?.every((part, axis) => part === corners[2][axis])) {
            corners.pop();
          }
          let mesh = loose.get(layer);
          if (!mesh) {
            loose.set(layer, (mesh = { layer, corners: [], colors: [] }));
            target?.meshes.push(mesh);
          }
          addFaces(mesh, [corners], colorOf());
          break;
        }
        case 'HATCH': {
          const color = colorOf() ?? FILL_COLOR;
          // a pattern lets the paper through: half way to white
          const tone = number(70) ? color : hex([1, 3, 5].map((digit) => (parseInt(color.slice(digit, digit + 2), 16) + 255) / 2));
          if (!addFill(hatchRegions(body), layer, tone, up) && target) {
            skipped[type] = (skipped[type] ?? 0) + 1;
          }
          break;
        }
        case 'SOLID':
        case 'TRACE': {
          // its last two corners are swapped; a triangle says the third twice
          const [a, b, c, d = c] = [10, 11, 12, 13].flatMap((code) => pointsAt(code).slice(0, 1));
          const outer = [a, b, d, c].filter(
            (corner, k, all) => corner?.every(Number.isFinite) && !(k === 3 && String(corner) === String(all[2])),
          );
          if (!addFill(outer.length > 2 ? [{ outer, holes: [] }] : [], layer, colorOf() ?? FILL_COLOR, up) && target) {
            skipped[type] = (skipped[type] ?? 0) + 1;
          }
          break;
        }
        case 'TEXT':
        case 'ATTRIB': {
          const [sideways, upwards] = [number(72), number(73)];
          // stretched between two points (3, 5) it begins at the first, as one without a side to lie on
          const isPlain = (!sideways && !upwards) || sideways === 3 || sideways === 5;
          const at: Point3 = isPlain ? [number(10), number(20), number(30)] : [number(11), number(21), number(31)];
          if (type === 'TEXT' || !(number(70) & 1)) {
            addText(
              {
                lines: [withSigns(body.find(([code]) => code === 1)?.[1] ?? '')],
                height: number(40),
                across: isPlain ? 0 : sideways === 2 ? 1 : sideways ? 0.5 : 0,
                pitch: 0,
                at: fromPlane(at, up),
                scale: [number(41, 1) || 1, 1, 1],
                rotation: number(50),
                ...(up && { up }),
                layer,
                color: colorOf(),
              },
              isPlain ? null : sideways === 4 || upwards === 2 ? 0.5 : upwards === 3 ? 0 : 1,
            );
          }
          break;
        }
        case 'MTEXT': {
          const height = number(40);
          const [attached, width] = [number(71, 1) - 1, number(41)];
          const lines = mtextLines(
            body
              .filter(([code]) => code === 3 || code === 1)
              .map(([, value]) => value)
              .join(''),
          );
          // which way it reads: an angle, or a direction in the drawing's axes
          const way = pointsAt(11)[0];
          const [x, y] = planeAxes(up ?? [0, 0, 1]).map((axis) => (way ? axis.reduce((sum, part, k) => sum + part * way[k], 0) : 0));
          addText(
            {
              lines: width > 0 && height > 0 ? wrapped(lines, width / (LETTER_WIDTH * height)) : lines,
              height,
              across: (attached % 3) / 2,
              // five thirds of the height from line to line, times the drawing's own factor
              pitch: ((number(44, 1) || 1) * height * 5) / 3,
              at: [number(10), number(20), number(30)],
              scale: [1, 1, 1],
              rotation: way ? (Math.atan2(y, x) * 180) / Math.PI : number(50),
              ...(up && { up }),
              layer,
              color: colorOf(),
            },
            Math.floor(attached / 3) / 2,
          );
          break;
        }
        case 'ATTDEF':
          // what a block asks for: the answers (ATTRIB) stand beside each insert
          break;
        case 'SEQEND':
          finishPolyline();
          break;
        case 'BLOCK': {
          const name = body.find(([code]) => code === 2)?.[1] ?? '';
          target = blocks[name] = emptyBlock([number(10), number(20), number(30)]);
          loose = new Map();
          break;
        }
        case 'ENDBLK':
          finishPolyline();
          target = null;
          break;
        case 'INSERT': {
          const rotation = number(50);
          const [cos, sin] = [Math.cos((rotation * Math.PI) / 180), Math.sin((rotation * Math.PI) / 180)];
          const [columns, rows] = [Math.max(1, number(70, 1)), Math.max(1, number(71, 1))];
          const copies = columns * rows <= MAX_COPIES ? columns * rows : 1;
          for (let copy = 0; copy < copies; copy++) {
            // rows and columns turn with the block, but do not grow with it
            const [across, along] = [(copy % columns) * number(44), Math.floor(copy / columns) * number(45)];
            target?.inserts.push({
              block: body.find(([code]) => code === 2)?.[1] ?? '',
              at: fromPlane([number(10) + across * cos - along * sin, number(20) + across * sin + along * cos, number(30)], up),
              scale: [number(41, 1), number(42, 1), number(43, 1)],
              rotation,
              ...(up && { up }),
              layer,
            });
          }
          break;
        }
        default:
          if (target) {
            skipped[type] = (skipped[type] ?? 0) + 1;
          }
      }
    }
    finishPolyline();
  };
  readSection('TABLES');
  readSection('BLOCKS');
  target = top;
  loose = new Map();
  readSection('ENTITIES');
  if (isEmpty(top)) {
    // everything drawn on the sheet: then that is the drawing
    delete skipped.PAPERSPACE;
    isSheet = true;
    readSection('ENTITIES');
  }
  // empty blocks (a layout's *Paper_Space, an empty definition) are no components
  for (const [name, block] of Object.entries(blocks)) {
    if (isEmpty(block)) {
      delete blocks[name];
    }
  }
  // an insert of a block that is missing or empty brings nothing – named as left out
  const missing = top.inserts.filter((insert) => !blocks[insert.block]).length;
  if (missing) {
    skipped.INSERT = missing;
  }
  return {
    segments: top.segments,
    meshes: top.meshes,
    fills: top.fills,
    texts: top.texts,
    inserts: top.inserts.filter((insert) => blocks[insert.block]),
    blocks,
    layers,
    unit,
    skipped,
  };
};

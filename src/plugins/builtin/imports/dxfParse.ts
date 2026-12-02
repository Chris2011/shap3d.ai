// Reading an ASCII DXF drawing into straight segments: lines, polylines (with arcs from their bulges), circles and arcs,
// each with its layer, the blocks with where they are inserted, and the drawing's unit. Plain text only – checked in
// scripts/checks/dxf.check.mts.
// shortcut: splines, ellipses, text and hatches are counted as left out, an INSERT's rows and columns (70/71) give only
// its first copy, and an entity's own extrusion direction (codes 210–230) is ignored, so arcs drawn in a turned plane
// come in flat – read them when drawings need them.

export type Point3 = [number, number, number];

export interface DxfSegment {
  start: Point3;
  end: Point3;
  layer: string;
}

/** a block placed in the drawing (or in another block): at `at`, scaled, then turned about z (degrees) */
export interface DxfInsert {
  block: string;
  at: Point3;
  scale: Point3;
  rotation: number;
  layer: string;
}

/** a block's lines and inserts, measured from its base point */
export interface DxfBlock {
  base: Point3;
  segments: DxfSegment[];
  inserts: DxfInsert[];
}

export interface DxfDrawing {
  segments: DxfSegment[];
  inserts: DxfInsert[];
  /** the blocks by name – only those with something in them */
  blocks: Record<string, DxfBlock>;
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

/** segments for a full circle – as the app draws circles */
const CIRCLE_SEGMENTS = 24;

/** points along an arc about `centre` from angle `from` by `sweep` (radians, positive = counter-clockwise) */
const arcPoints = (centre: Point3, radius: number, from: number, sweep: number): Point3[] => {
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

/** the file as [code, value] pairs */
const pairsOf = (text: string): [number, string][] => {
  const lines = text.split(/\r?\n/);
  const pairs: [number, string][] = [];
  for (let index = 0; index + 1 < lines.length; index += 2) {
    const code = Number(lines[index].trim());
    if (!Number.isInteger(code)) {
      throw new Error('not a DXF drawing'); // i18n-ignore – the caller shows its own message
    }
    pairs.push([code, lines[index + 1].trim()]);
  }
  return pairs;
};

export const parseDxf = (text: string): DxfDrawing => {
  const pairs = pairsOf(text);
  const top: DxfBlock = { base: [0, 0, 0], segments: [], inserts: [] };
  const blocks: Record<string, DxfBlock> = {};
  const skipped: Record<string, number> = {};
  /** where entities go: the drawing, or the block being read */
  let target: DxfBlock | null = top;
  let unit: number | null = null;

  // $INSUNITS in the header
  const units = pairs.findIndex(([code, value]) => code === 9 && value === '$INSUNITS');
  if (units >= 0 && pairs[units + 1]?.[0] === 70) {
    unit = UNITS[Number(pairs[units + 1][1])] ?? null;
  }

  const line = (points: Point3[], layer: string) => {
    for (let index = 0; index + 1 < points.length; index++) {
      const [start, end] = [points[index], points[index + 1]];
      if (Math.hypot(end[0] - start[0], end[1] - start[1], end[2] - start[2]) > 1e-9) {
        target?.segments.push({ start, end, layer });
      }
    }
  };

  /** an old-style POLYLINE being collected from its VERTEX entities */
  let polyline: { layer: string; closed: boolean; points: Point3[]; bulges: number[] } | null = null;
  const finishPolyline = () => {
    if (polyline) {
      const { points, bulges, closed, layer } = polyline;
      const corners = closed ? [...points, points[0]] : points;
      line(
        corners.slice(0, -1).flatMap((point, at) => bulgePoints(point, corners[at + 1], bulges[at] ?? 0).slice(at ? 1 : 0)),
        layer,
      );
    }
    polyline = null;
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
      const layer = body.find(([code]) => code === 8)?.[1] ?? '0';
      switch (type) {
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
          line(arcPoints([number(10), number(20), number(30)], number(40), 0, 2 * Math.PI), layer);
          break;
        case 'ARC': {
          const [from, to] = [(number(50) * Math.PI) / 180, (number(51) * Math.PI) / 180];
          let sweep = to - from;
          if (sweep <= 0) {
            sweep += 2 * Math.PI;
          }
          line(arcPoints([number(10), number(20), number(30)], number(40), from, sweep), layer);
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
          polyline = { layer, closed: (number(70) & 1) === 1, points, bulges };
          finishPolyline();
          break;
        }
        case 'POLYLINE':
          finishPolyline();
          polyline = { layer, closed: (number(70) & 1) === 1, points: [], bulges: [] };
          break;
        case 'VERTEX':
          polyline?.points.push([number(10), number(20), number(30)]);
          polyline?.bulges.push(number(42));
          break;
        case 'SEQEND':
          finishPolyline();
          break;
        case 'BLOCK': {
          const name = body.find(([code]) => code === 2)?.[1] ?? '';
          target = blocks[name] = { base: [number(10), number(20), number(30)], segments: [], inserts: [] };
          break;
        }
        case 'ENDBLK':
          finishPolyline();
          target = null;
          break;
        case 'INSERT':
          target?.inserts.push({
            block: body.find(([code]) => code === 2)?.[1] ?? '',
            at: [number(10), number(20), number(30)],
            scale: [number(41, 1), number(42, 1), number(43, 1)],
            rotation: number(50),
            layer,
          });
          break;
        default:
          if (target) {
            skipped[type] = (skipped[type] ?? 0) + 1;
          }
      }
    }
    finishPolyline();
  };
  readSection('BLOCKS');
  target = top;
  readSection('ENTITIES');
  // empty blocks (a layout's *Paper_Space, an empty definition) are no components
  for (const [name, block] of Object.entries(blocks)) {
    if (!block.segments.length && !block.inserts.length) {
      delete blocks[name];
    }
  }
  // an insert of a block that is missing or empty brings nothing – named as left out
  const missing = top.inserts.filter((insert) => !blocks[insert.block]).length;
  if (missing) {
    skipped.INSERT = missing;
  }
  return { segments: top.segments, inserts: top.inserts.filter((insert) => blocks[insert.block]), blocks, unit, skipped };
};

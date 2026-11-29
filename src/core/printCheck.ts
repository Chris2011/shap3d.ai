// Checking a body for 3D printing: edges with only one face (holes in the skin), edges with more than two faces (not a
// clean solid), faces turned the wrong way, and overhangs – faces facing down steeper than the printer can bridge.
// Plain numbers only (scripts/checks/printCheck.check.mts); engine/commands/printCheck.ts reads a group into it.

type V3 = [number, number, number];

/** a face for the check: its loops of vertex ids (outline first), its normal (from the outline's order) and area */
export interface CheckFace {
  id: number;
  loops: number[][];
  normal: V3;
  area: number;
}

export interface PrintCheck {
  /** edges (as their two vertex ids) with one face only */
  openEdges: [number, number][];
  /** edges with three or more faces */
  crowdedEdges: [number, number][];
  /** faces turned against their neighbours – or all of a piece that is inside out */
  flippedFaces: number[];
  /** faces facing down steeper than the angle, not lying on the build plate */
  overhangFaces: number[];
  overhangArea: number;
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const undirected = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

/** a loop's turning about the normal: positive counter-clockwise seen from where the normal points */
const turning = (loop: number[], positions: (id: number) => V3, normal: V3) => {
  let sum: V3 = [0, 0, 0];
  loop.forEach((id, index) => {
    const term = cross(positions(id), positions(loop[(index + 1) % loop.length]));
    sum = [sum[0] + term[0], sum[1] + term[1], sum[2] + term[2]];
  });
  return dot(sum, normal);
};

/**
 * Checks faces that are meant to be one closed body. `overhang` is the steepest a face may face down, in degrees from
 * the vertical (45° is usual): a face whose normal points down more than that – and that does not lie on the build
 * plate (the lowest height) – is an overhang.
 */
export const printCheck = (faces: CheckFace[], positions: (id: number) => V3, overhang = 45): PrintCheck => {
  // every edge with the faces walking along it and which way (outlines counter-clockwise, holes clockwise)
  const uses = new Map<string, { face: number; from: number; to: number }[]>();
  for (const face of faces) {
    face.loops.forEach((loop, index) => {
      const forwards = turning(loop, positions, face.normal) >= 0 === (index === 0);
      const ordered = forwards ? loop : [...loop].reverse();
      ordered.forEach((from, at) => {
        const to = ordered[(at + 1) % ordered.length];
        const key = undirected(from, to);
        uses.set(key, [...(uses.get(key) ?? []), { face: face.id, from, to }]);
      });
    });
  }
  const openEdges: [number, number][] = [];
  const crowdedEdges: [number, number][] = [];
  const neighbours = new Map<number, { face: number; same: boolean }[]>();
  for (const list of uses.values()) {
    if (list.length === 1) {
      openEdges.push([list[0].from, list[0].to]);
    } else if (list.length > 2) {
      crowdedEdges.push([list[0].from, list[0].to]);
    } else {
      // two faces: in a clean body they walk the edge in opposite directions
      const [a, b] = list;
      const same = a.from === b.from;
      neighbours.set(a.face, [...(neighbours.get(a.face) ?? []), { face: b.face, same }]);
      neighbours.set(b.face, [...(neighbours.get(b.face) ?? []), { face: a.face, same }]);
    }
  }
  // each connected piece: which faces turn the other way than the first; the smaller side counts as flipped, unless the
  // piece would then be inside out (a negative volume) – then the other side does
  const byId = new Map(faces.map((face) => [face.id, face]));
  const flip = new Map<number, boolean>();
  const flippedFaces: number[] = [];
  for (const start of faces) {
    if (flip.has(start.id)) {
      continue;
    }
    const piece: number[] = [];
    const queue = [start.id];
    flip.set(start.id, false);
    while (queue.length) {
      const id = queue.shift()!;
      piece.push(id);
      for (const { face, same } of neighbours.get(id) ?? []) {
        if (!flip.has(face)) {
          flip.set(face, flip.get(id) !== same);
          queue.push(face);
        }
      }
    }
    const turned = piece.filter((id) => flip.get(id));
    const kept = piece.filter((id) => !flip.get(id));
    let [wrong, right] = turned.length <= kept.length ? [turned, kept] : [kept, turned];
    const volume = (ids: number[], sign: number) =>
      ids.reduce((sum, id) => {
        const face = byId.get(id)!;
        return sum + (sign * dot(positions(face.loops[0][0]), face.normal) * face.area) / 3;
      }, 0);
    if (volume(right, 1) + volume(wrong, -1) < 0) {
      [wrong, right] = [right, wrong];
    }
    flippedFaces.push(...wrong);
  }
  // overhangs, with each face's normal as it should point
  const wrongWay = new Set(flippedFaces);
  const lowest = Math.min(...faces.flatMap((face) => face.loops.flat().map((id) => positions(id)[2])));
  const limit = -Math.sin(((90 - overhang) * Math.PI) / 180);
  const overhangFaces: number[] = [];
  let overhangArea = 0;
  for (const face of faces) {
    const z = face.normal[2] * (wrongWay.has(face.id) ? -1 : 1);
    const onPlate = face.loops[0].every((id) => Math.abs(positions(id)[2] - lowest) < 1e-6);
    if (z < limit - 1e-9 && !onPlate) {
      overhangFaces.push(face.id);
      overhangArea += face.area;
    }
  }
  return { openEdges, crowdedEdges, flippedFaces, overhangFaces, overhangArea };
};

/** is it fit to print: closed, every edge between two faces, all facing out */
export const printable = (check: PrintCheck) => !check.openEdges.length && !check.crowdedEdges.length && !check.flippedFaces.length;

/** a face's normal and area from its outline (for a check without the model) */
export const faceGeometry = (loops: V3[][]) => {
  const area = (loop: V3[]) => {
    let sum: V3 = [0, 0, 0];
    loop.forEach((point, index) => {
      const term = cross(point, loop[(index + 1) % loop.length]);
      sum = [sum[0] + term[0], sum[1] + term[1], sum[2] + term[2]];
    });
    return sum;
  };
  const outer = area(loops[0]);
  const length = Math.hypot(...outer);
  const normal: V3 = length ? [outer[0] / length, outer[1] / length, outer[2] / length] : [0, 0, 1];
  const holes = loops.slice(1).reduce((sum, loop) => sum + Math.hypot(...area(loop)) / 2, 0);
  return { normal, area: length / 2 - holes };
};

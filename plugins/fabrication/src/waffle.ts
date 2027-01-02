// Two stacks of plates across each other, slotted halfway where they meet, so they plug together without glue – plain
// numbers only, tested in test/waffle.test.ts.
import { chainSegments, planeAxes, slicePlates, withoutNeedless, type Axis, type Plate, type Point2 } from './slicing.ts';

export interface WaffleSettings {
  axis: Axis;
  /** the axis the second stack lies across – '' or the same one: a single stack, without slots */
  cross: Axis | '';
  spacing: number;
  /** how wide the slots are in metres: the thickness of the material */
  thickness: number;
}

/** plates per stack – every crossing costs time, and 100 × 100 are 10,000 of them */
const MOST = 100;

/** where outlines cross the line p = `at`, sorted by q */
const crossings = (outlines: Point2[][], at: number, along: 0 | 1 = 0) => {
  const found: number[] = [];
  for (const outline of outlines) {
    outline.forEach((start, index) => {
      const end = outline[(index + 1) % outline.length];
      if (start[along] > at !== end[along] > at) {
        found.push(crossing(start, end, at, along));
      }
    });
  }
  return found.sort((a, b) => a - b);
};

/** the other coordinate where a side crosses p = `at` – the same number whichever way the side runs */
const crossing = (start: Point2, end: Point2, at: number, along: 0 | 1) => {
  const [a, b] = start[along] < end[along] ? [start, end] : [end, start];
  const other = along ? 0 : 1;
  return a[other] + ((b[other] - a[other]) * (at - a[along])) / (b[along] - a[along]);
};

/** the solid stretches on the line p = `at` */
const solidOn = (outlines: Point2[][], at: number, along: 0 | 1 = 0) => {
  const cuts = crossings(outlines, at, along);
  return Array.from({ length: Math.floor(cuts.length / 2) }, (_, index) => [cuts[index * 2], cuts[index * 2 + 1]]);
};

/** a slot `left` < p < `right`, q > `floor` */
export interface Slot {
  left: number;
  right: number;
  floor: number;
}

/**
 * Takes slots that lie beside each other out of outlines (solid on their left): what of them lies outside the slots, and
 * the sides of the slots where they run through solid.
 */
export const cutSlots = (outlines: Point2[][], slots: Slot[]): Point2[][] => {
  const segments: [Point2, Point2][] = [];
  for (const outline of outlines) {
    outline.forEach((start, index) => {
      const end = outline[(index + 1) % outline.length];
      const [low, high] = [Math.min(start[0], end[0]), Math.max(start[0], end[0])];
      const near = slots.filter(({ left, right }) => high >= left && low <= right);
      const points: Point2[] = [start];
      for (const { left, right, floor } of near) {
        for (const at of [left, right]) {
          if (start[0] > at !== end[0] > at) {
            points.push([at, crossing(start, end, at, 0)]);
          }
        }
        if (start[1] > floor !== end[1] > floor) {
          points.push([crossing(start, end, floor, 1), floor]);
        }
      }
      const far = ([p, q]: Point2) => (p - start[0]) * (end[0] - start[0]) + (q - start[1]) * (end[1] - start[1]);
      points.sort((one, other) => far(one) - far(other)).push(end);
      for (let part = 1; part < points.length; part++) {
        const [from, to] = [points[part - 1], points[part]];
        const [p, q] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
        const inSlot = near.some(({ left, right, floor }) => p > left && p < right && q > floor);
        if (!inSlot && (from[0] !== to[0] || from[1] !== to[1])) {
          segments.push([from, to]);
        }
      }
    });
  }
  for (const { left, right, floor } of slots) {
    for (const [low, high] of solidOn(outlines, left)) {
      if (high > floor) {
        segments.push([
          [left, Math.max(low, floor)],
          [left, high],
        ]);
      }
    }
    for (const [low, high] of solidOn(outlines, right)) {
      if (high > floor) {
        segments.push([
          [right, high],
          [right, Math.max(low, floor)],
        ]);
      }
    }
    for (const [low, high] of solidOn(outlines, floor, 1)) {
      if (high > left && low < right) {
        segments.push([
          [Math.min(high, right), floor],
          [Math.max(low, left), floor],
        ]);
      }
    }
  }
  return chainSegments(segments)
    .map(withoutNeedless)
    .filter((outline) => outline.length >= 3);
};

/** outlines seen with `across` to the right and `up` (turned over for −1) upwards, still with the solid on their left – and back */
const turned = (outlines: Point2[][], swap: boolean, up: 1 | -1): Point2[][] =>
  outlines.map((outline) => {
    const points = outline.map(([u, v]): Point2 => (swap ? [v, u * up] : [u, v * up]));
    return swap !== up < 0 ? points.reverse() : points;
  });
const turnedBack = (outlines: Point2[][], swap: boolean, up: 1 | -1): Point2[][] =>
  outlines.map((outline) => {
    const points = outline.map(([p, q]): Point2 => (swap ? [q * up, p] : [p, q * up]));
    return swap !== up < 0 ? points.reverse() : points;
  });

/** a place for the number beside the slots: amid the widest solid of the strips next to the plate's middle */
const markOf = (outlines: Point2[][], slots: Slot[], thickness: number): Plate['mark'] => {
  const across = outlines.flat().map(([p]) => p);
  const [min, max] = [Math.min(...across), Math.max(...across)];
  const edges = [min, ...slots.map(({ left, right }) => (left + right) / 2), max];
  const strips = edges.slice(1).map((edge, index) => ({ at: (edge + edges[index]) / 2, room: edge - edges[index] - thickness }));
  const middle = (min + max) / 2;
  strips.sort((a, b) => Math.abs(a.at - middle) - Math.abs(b.at - middle));
  const places = strips
    .slice(0, 2)
    .flatMap(({ at, room }) =>
      solidOn(outlines, at).map(([low, high]) => ({ at: [at, (low + high) / 2] as Point2, room: Math.min(room, high - low) })),
    );
  return places.sort((a, b) => b.room - a.room)[0];
};

/**
 * The plates of both stacks, numbered through. Where two meet they share the line between them: above the middle of its
 * (longest) solid stretch the first is slotted, below it the second, which so slides down onto the first.
 * shortcut: a slot runs on to the edge through whatever follows, so over a cavity a plate may fall in pieces; joining
 * such bodies needs plates cut apart on purpose.
 */
export const waffle = (triangles: number[], { axis, cross, spacing, thickness }: WaffleSettings): Plate[] => {
  const first = slicePlates(triangles, { axis, spacing });
  if (!cross || cross === axis) {
    return first;
  }
  if (!(thickness > 0 && thickness < spacing)) {
    return [];
  }
  const second = slicePlates(triangles, { axis: cross, spacing });
  if (first.length > MOST || second.length > MOST) {
    return [];
  }
  /** the plates with the other stack's axis across, the slots opening upwards */
  const views = [
    { plates: first, swap: planeAxes(axis)[1] !== 'xyz'.indexOf(cross), up: 1 as const },
    { plates: second, swap: planeAxes(cross)[1] !== 'xyz'.indexOf(axis), up: -1 as const },
  ];
  const turnedPlates = views.map(({ plates, swap, up }) => plates.map(({ outlines }) => turned(outlines, swap, up)));
  const slots = [first.map((): Slot[] => []), second.map((): Slot[] => [])];
  const half = thickness / 2;
  first.forEach((plateA, i) =>
    second.forEach((plateB, j) => {
      const [longest] = solidOn(turnedPlates[0][i], plateB.at).sort(([low1, high1], [low2, high2]) => high2 - low2 - (high1 - low1));
      if (!longest) {
        return;
      }
      const middle = (longest[0] + longest[1]) / 2;
      slots[0][i].push({ left: plateB.at - half, right: plateB.at + half, floor: middle });
      slots[1][j].push({ left: plateA.at - half, right: plateA.at + half, floor: -middle });
    }),
  );
  return views.flatMap(({ plates, swap, up }, stack) =>
    plates.map((plate, index) => {
      const outlines = cutSlots(turnedPlates[stack][index], slots[stack][index]);
      const mark = markOf(outlines, slots[stack][index], thickness);
      return {
        ...plate,
        number: plate.number + stack * first.length,
        outlines: turnedBack(outlines, swap, up),
        mark: mark && { ...mark, at: turnedBack([[mark.at]], swap, up)[0][0] },
      };
    }),
  );
};

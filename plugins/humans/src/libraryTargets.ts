// Targets from the library – the animal packs (Animal 01–04), the ears, noses, hands … of the community or own ones –
// as sliders of their own: a modifier "library/<asset id>" from 0 to 1. A .target file is MakeHuman's text: per line a
// vertex number and its offset in decimetres, Y up. Pure: the tests run it in node.
import type { Target } from './data.ts';

/** the modifier of a library target starts with this, its asset id follows */
export const LIBRARY_PREFIX = 'library/';
export const isLibraryModifier = (mod: string) => mod.startsWith(LIBRARY_PREFIX);

/** a .target file's offsets by MakeHuman's vertex number – metres, Z up, the figure facing −Y, as the body data */
export const parseTarget = (text: string) => {
  const read = new Map<number, [number, number, number]>();
  for (const line of text.split(/\r?\n/)) {
    const [index, x, y, z] = line
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (line.trim().startsWith('#') || !Number.isInteger(index) || ![x, y, z].every(Number.isFinite)) {
      continue;
    }
    read.set(index, [x / 10, -z / 10, y / 10]);
  }
  return read;
};

/** the offsets of the vertices a mesh has (`numbers`: MakeHuman's number of each of its vertices) as one of its targets */
export const targetOn = (offsets: Map<number, [number, number, number]>, numbers: ArrayLike<number>): Target => {
  const indices: number[] = [];
  const values: number[] = [];
  for (let k = 0; k < numbers.length; k++) {
    const offset = offsets.get(numbers[k]);
    if (offset) {
      indices.push(k);
      values.push(...offset);
    }
  }
  return { indices: Uint16Array.from(indices), offsets: Float32Array.from(values) };
};

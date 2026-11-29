// The basic shapes of the catalog: what each one asks for, and the s3d script that builds it at a point – plain numbers
// and text only, tested in test/shapes.test.ts. The round shapes use the app's own s3d calls (so the polygon panel can
// change their segments later); the barrel roof and the gear are built here as polyhedra.

export type ShapeKind = 'cylinder' | 'sphere' | 'dome' | 'cone' | 'pyramid' | 'wedge' | 'torus' | 'tube' | 'barrel' | 'gear';
export type Point = [number, number, number];
export type PolyFace = number[] | { outer: number[]; holes: number[][] };

/** a field of a shape: a length (metres, typed in mm) or a whole number */
export interface ShapeField {
  key: string;
  kind: 'length' | 'count';
  value: number;
  min: number;
}

const length = (key: string, value: number, min = 0.001): ShapeField => ({ key, kind: 'length', value, min });
const count = (key: string, value: number, min: number): ShapeField => ({ key, kind: 'count', value, min });

export const SHAPES: Record<ShapeKind, ShapeField[]> = {
  cylinder: [length('radius', 0.25), length('height', 0.5), count('segments', 24, 3)],
  sphere: [length('radius', 0.25), count('segments', 24, 4)],
  dome: [length('radius', 0.25), count('segments', 24, 4)],
  cone: [length('radius', 0.25), length('height', 0.5), count('segments', 24, 3)],
  pyramid: [length('edge', 0.5), length('height', 0.4), count('sides', 4, 3)],
  wedge: [length('width', 0.5), length('depth', 0.5), length('height', 0.3)],
  torus: [length('ring', 0.3), length('pipe', 0.08), count('segments', 24, 3)],
  tube: [length('outer', 0.25), length('inner', 0.2), length('height', 0.5), count('segments', 24, 3)],
  barrel: [length('width', 1), length('length', 2), count('segments', 12, 2)],
  gear: [count('teeth', 20, 6), length('module', 0.005), length('thickness', 0.02), length('bore', 0.02, 0)],
};

export const SHAPE_KINDS = Object.keys(SHAPES) as ShapeKind[];

/** the default values of a shape, by field */
export const defaultsOf = (kind: ShapeKind) => Object.fromEntries(SHAPES[kind].map((field) => [field.key, field.value]));

/** a circle (or any regular polygon) counter-clockwise in x–y */
const ring = (radius: number, segments: number, start = 0): [number, number][] =>
  Array.from({ length: segments }, (_, index) => {
    const angle = start + (2 * Math.PI * index) / segments;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  });

/**
 * An upright prism from 0 to `height`: an outline counter-clockwise in x–y (it may be concave) with holes in it – its
 * faces facing out.
 */
export const prism = (outline: [number, number][], holes: [number, number][][], height: number) => {
  const points: Point[] = [];
  const loop = (shape: [number, number][]) => {
    const start = points.length;
    points.push(...shape.map(([x, y]): Point => [x, y, 0]), ...shape.map(([x, y]): Point => [x, y, height]));
    return { bottom: shape.map((_, index) => start + index), top: shape.map((_, index) => start + shape.length + index) };
  };
  const outer = loop(outline);
  const inner = holes.map(loop);
  const faces: PolyFace[] = [
    { outer: [...outer.bottom].reverse(), holes: inner.map((hole) => [...hole.bottom].reverse()) },
    { outer: outer.top, holes: inner.map((hole) => hole.top) },
  ];
  const walls = (bottom: number[], top: number[], inward: boolean) =>
    bottom.forEach((_, index) => {
      const next = (index + 1) % bottom.length;
      faces.push(inward ? [bottom[next], bottom[index], top[index], top[next]] : [bottom[index], bottom[next], top[next], top[index]]);
    });
  walls(outer.bottom, outer.top, false);
  inner.forEach((hole) => walls(hole.bottom, hole.top, true));
  return { points, faces };
};

/** a barrel roof: a half cylinder lying along y, `width` across, its crown width / 2 high, standing on z = 0, centred */
export const barrelRoof = (width: number, roofLength: number, segments: number) => {
  const radius = width / 2;
  const arc = Array.from({ length: segments + 1 }, (_, index): [number, number] => {
    const angle = (Math.PI * index) / segments;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  });
  const { points, faces } = prism(arc, [], roofLength);
  // the profile lies in x–z, its length along y: swapping y and z mirrors, so every face is turned round again
  return {
    points: points.map(([x, y, z]): Point => [x, z - roofLength / 2, y]),
    faces: faces.map((face) => (Array.isArray(face) ? [...face].reverse() : { outer: [...face.outer].reverse(), holes: face.holes })),
  };
};

/**
 * A spur gear lying on z = 0, centred: `teeth` straight teeth of module `module` (pitch circle module · teeth / 2, tip
 * one module above it, root 1.25 below), `thickness` high, a round bore in the middle (0: none).
 */
export const gear = (teeth: number, module: number, thickness: number, bore: number) => {
  const pitch = (module * teeth) / 2;
  const [tip, root] = [pitch + module, pitch - 1.25 * module];
  const step = (2 * Math.PI) / teeth;
  const at = (radius: number, angle: number): [number, number] => [radius * Math.cos(angle), radius * Math.sin(angle)];
  const outline = Array.from({ length: teeth }, (_, index) => {
    const middle = index * step;
    return [at(root, middle - 0.25 * step), at(tip, middle - 0.12 * step), at(tip, middle + 0.12 * step), at(root, middle + 0.25 * step)];
  }).flat();
  const holes = bore > 0 && bore / 2 < root * 0.9 ? [ring(bore / 2, 24)] : [];
  return prism(outline, holes, thickness);
};

const round = (value: number) => Math.round(value * 1e6) / 1e6;
const list = (values: number[]) => `[${values.map(round).join(', ')}]`;

/** a field's value, kept to its minimum (whole numbers for counts) */
const valueOf = (kind: ShapeKind, values: Record<string, number>, key: string) => {
  const field = SHAPES[kind].find((candidate) => candidate.key === key)!;
  const value = Number.isFinite(values[key]) ? values[key] : field.value;
  return Math.max(field.min, field.kind === 'count' ? Math.round(value) : value);
};

/** the s3d script that builds the shape standing on `at`, named `name` */
export const shapeCode = (kind: ShapeKind, values: Record<string, number>, at: Point, name: string) => {
  const get = (key: string) => valueOf(kind, values, key);
  const [x, y, z] = at;
  const label = JSON.stringify(name);
  const polyhedron = ({ points, faces }: { points: Point[]; faces: PolyFace[] }) =>
    `s3d.group(${label}, () => s3d.polyhedron(${JSON.stringify(points.map((point) => point.map((value, index) => round(value + at[index]))))}, ${JSON.stringify(faces)}));`;
  const named = (call: string) => `${call}.inst.name = ${label};`;
  switch (kind) {
    case 'cylinder':
      return named(`s3d.cylinder(${list(at)}, ${round(get('radius'))}, ${round(get('height'))}, { segments: ${get('segments')} })`);
    case 'sphere':
      return named(`s3d.sphere(${list([x, y, z + get('radius')])}, ${round(get('radius'))}, { segments: ${get('segments')} })`);
    case 'dome':
      return named(`s3d.dome(${list(at)}, ${round(get('radius'))}, { segments: ${get('segments')} })`);
    case 'cone':
      return named(`s3d.cone(${list(at)}, ${round(get('radius'))}, ${round(get('height'))}, { segments: ${get('segments')} })`);
    case 'pyramid':
      return named(`s3d.pyramid(${list(at)}, ${round(get('edge'))}, ${round(get('height'))}, { sides: ${get('sides')} })`);
    case 'wedge':
      return named(
        `s3d.wedge(${list([x - get('width') / 2, y - get('depth') / 2, z])}, ${round(get('width'))}, ${round(get('depth'))}, ${round(get('height'))})`,
      );
    case 'torus':
      return named(
        `s3d.torus(${list([x, y, z + get('pipe')])}, ${round(get('ring'))}, ${round(get('pipe'))}, { segments: ${get('segments')} })`,
      );
    case 'tube': {
      const inner = Math.min(get('inner'), get('outer') * 0.99);
      return named(
        `s3d.tube(${list(at)}, ${round(get('outer'))}, ${round(inner)}, ${round(get('height'))}, { segments: ${get('segments')} })`,
      );
    }
    case 'barrel':
      return polyhedron(barrelRoof(get('width'), get('length'), get('segments')));
    case 'gear':
      return polyhedron(gear(get('teeth'), get('module'), get('thickness'), get('bore')));
  }
};

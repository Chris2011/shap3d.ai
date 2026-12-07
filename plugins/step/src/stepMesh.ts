// What occt-import-js reads from a STEP file, turned into a plain tree: one node per assembly or part with its name, its
// triangles in metres and a colour per triangle. Plain numbers, no three.js, so the tests run in node.

export type Point = [number, number, number];

/** occt-import-js's answer (README "Processing the result"): colours 0–1 linear, positions and indices as flat arrays */
export interface OcctResult {
  success: boolean;
  root: OcctNode;
  meshes: OcctMesh[];
}
export interface OcctNode {
  name: string;
  meshes: number[];
  children: OcctNode[];
}
export interface OcctMesh {
  name: string;
  color?: number[];
  brep_faces?: { first: number; last: number; color: number[] | null }[];
  attributes: { position: { array: number[] } };
  index: { array: number[] };
}

/** a node's triangles: its meshes put together, a colour (#rrggbb) or null per triangle */
export interface StepMesh {
  vertices: Point[];
  faces: number[][];
  colors: (string | null)[];
}
export interface StepNode {
  name: string;
  mesh: StepMesh | null;
  children: StepNode[];
}

/** a linear colour channel (occt-import-js gives them so, for three.js) as sRGB */
const toSrgb = (value: number) => {
  const linear = Math.min(1, Math.max(0, value));
  return linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055;
};

export const hexOf = (rgb: number[]) =>
  `#${rgb
    .slice(0, 3)
    .map((value) =>
      Math.round(toSrgb(value) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** the meshes `indices` of the result as one mesh – null when they have no triangle */
const meshOf = (result: OcctResult, indices: number[]): StepMesh | null => {
  const mesh: StepMesh = { vertices: [], faces: [], colors: [] };
  for (const index of indices) {
    const source = result.meshes[index];
    if (!source) {
      continue;
    }
    const first = mesh.vertices.length;
    const positions = source.attributes.position.array;
    for (let at = 0; at + 2 < positions.length; at += 3) {
      mesh.vertices.push([positions[at], positions[at + 1], positions[at + 2]]);
    }
    const triangles = source.index.array;
    const fallback = source.color ? hexOf(source.color) : null;
    // each face of the solid may have a colour of its own, over a range of triangles
    const colorOf = (triangle: number) => {
      const face = source.brep_faces?.find((each) => triangle >= each.first && triangle <= each.last);
      return face?.color ? hexOf(face.color) : fallback;
    };
    for (let at = 0; at + 2 < triangles.length; at += 3) {
      mesh.faces.push([first + triangles[at], first + triangles[at + 1], first + triangles[at + 2]]);
      mesh.colors.push(colorOf(at / 3));
    }
  }
  return mesh.faces.length ? mesh : null;
};

/** the result as a tree – nodes with neither triangles nor children left out; null when nothing is left */
export const stepTree = (result: OcctResult, fallbackName: string): StepNode | null => {
  const walk = (node: OcctNode): StepNode | null => {
    const children = node.children.map(walk).filter((child) => child !== null);
    const mesh = meshOf(result, node.meshes);
    return mesh || children.length ? { name: node.name || fallbackName, mesh, children } : null;
  };
  return walk(result.root);
};

/** how many triangles the tree has */
export const triangleCount = (node: StepNode): number =>
  (node.mesh?.faces.length ?? 0) + node.children.reduce((sum, child) => sum + triangleCount(child), 0);

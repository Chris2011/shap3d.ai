// MakeHuman's default skeleton (CC0, assets/rig.s3dh – see tools/convert.mjs): 163 bones whose joints are the middles of
// vertices of the base mesh and its joint helpers, so they follow every slider, and the skin weights of 139 of them per
// base vertex. Pure numbers – the tests run them in node; building the bones and binding the skin is in skeleton.ts.

type Vec = [number, number, number];

export interface RigFile {
  /** parents first: name, parent, the MakeHuman vertices whose middle is the head, and those of the tail */
  bones: [string, string | null, number[], number[]][];
  /** per bone: [vertex, weight, vertex, weight, …] (MakeHuman numbers) */
  weights: Record<string, number[]>;
}

export const readRig = (text: string): RigFile => {
  const read = JSON.parse(text) as RigFile;
  if (!Array.isArray(read?.bones) || typeof read.weights !== 'object') {
    throw new Error('not a rig file'); // i18n-ignore – programming error
  }
  return read;
};

/** the middle of some vertices – null when one of them is not known */
const middleOf = (vertices: number[], positionOf: (index: number) => Vec | undefined): Vec | null => {
  const sum: Vec = [0, 0, 0];
  for (const vertex of vertices) {
    const point = positionOf(vertex);
    if (!point) {
      return null;
    }
    sum[0] += point[0];
    sum[1] += point[1];
    sum[2] += point[2];
  }
  return vertices.length ? [sum[0] / vertices.length, sum[1] / vertices.length, sum[2] / vertices.length] : null;
};

/** every bone's head and tail where the shaped body has them (parents first) */
export const jointsOf = (rig: RigFile, positionOf: (index: number) => Vec | undefined) =>
  rig.bones.map(([name, parent, head, tail]) => ({ name, parent, head: middleOf(head, positionOf), tail: middleOf(tail, positionOf) }));

/** per MakeHuman vertex: [bone index, weight] for the bones in `bones` (an index into it) */
export const weightsByVertex = (rig: RigFile, bones: string[]) => {
  const byVertex = new Map<number, [number, number][]>();
  bones.forEach((name, bone) => {
    const flat = rig.weights[name] ?? [];
    for (let k = 0; k < flat.length; k += 2) {
      const list = byVertex.get(flat[k]) ?? byVertex.set(flat[k], []).get(flat[k])!;
      list.push([bone, flat[k + 1]]);
    }
  });
  return byVertex;
};

/**
 * the weights of a vertex hung on base vertices (a body vertex on itself, a fitted one on three): their weights
 * mixed by the shares, at most `most` bones, summing to 1 – empty when none of them has weights
 */
export const blendWeights = (refs: [number, number][], byVertex: Map<number, [number, number][]>, most = 4): [number, number][] => {
  const sums = new Map<number, number>();
  for (const [vertex, share] of refs) {
    for (const [bone, weight] of byVertex.get(vertex) ?? []) {
      sums.set(bone, (sums.get(bone) ?? 0) + weight * share);
    }
  }
  const strongest = [...sums]
    .filter(([, weight]) => weight > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, most);
  const total = strongest.reduce((sum, [, weight]) => sum + weight, 0);
  return total > 0 ? strongest.map(([bone, weight]) => [bone, weight / total]) : [];
};

/**
 * the weights of a piece's vertex: the bones it hangs on by name (muscles, swinging hair), and for what is missing to 1
 * those of the base vertices it lies on
 */
export const weightsOfPiece = (
  piece: { refs: (index: number) => [number, number][]; bones?: (index: number) => [string, number][] },
  index: number,
  byVertex: Map<number, [number, number][]>,
  indexOf: Map<string, number>,
  most = 4,
): [number, number][] => {
  const own = (piece.bones?.(index) ?? []).flatMap(([name, weight]): [number, number][] =>
    indexOf.has(name) ? [[indexOf.get(name)!, weight]] : [],
  );
  const left = 1 - own.reduce((sum, [, weight]) => sum + weight, 0);
  const base = left > 1e-3 ? blendWeights(piece.refs(index), byVertex, most) : [];
  if (!own.length || !base.length) {
    return own.length ? own : base;
  }
  const all = [...own, ...base.map(([bone, weight]): [number, number] => [bone, weight * left])].sort((a, b) => b[1] - a[1]).slice(0, most);
  const total = all.reduce((sum, [, weight]) => sum + weight, 0);
  return all.map(([bone, weight]) => [bone, weight / total]);
};

/** a bone's side from its name ("upperarm01.L") and the name of its partner */
export const sideOf = (name: string): { side?: 'L' | 'R'; mirror?: string } => {
  const match = /^(.*)\.(L|R)$/.exec(name);
  return match ? { side: match[2] as 'L' | 'R', mirror: `${match[1]}.${match[2] === 'L' ? 'R' : 'L'}` } : {};
};

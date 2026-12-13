// MakeHuman's proxy files – eyes now, clothes, hair and body parts with the next step: an .mhclo says for every vertex
// of its mesh (.obj) which three vertices of the base mesh it hangs on, with what weights and offset, so it follows the
// body's shape. And .mhmat materials. Rebuilt from MakeHuman's documented file formats, no MakeHuman code.
// Pure: the tests run it in node.

type Vec = [number, number, number];

export interface Mhclo {
  name: string;
  objFile: string;
  material: string;
  /** per axis (MakeHuman's x, y, z): two base vertices and the distance they had when the proxy was made */
  scales: Partial<Record<'x' | 'y' | 'z', [number, number, number]>>;
  /** per proxy vertex: three base vertices (MakeHuman numbers), their weights and an offset in MakeHuman's units */
  refs: { v: Vec; w: Vec; d: Vec }[];
  /** the base mesh's vertices it covers (MakeHuman numbers) – the body's faces on them are hidden while it is worn */
  deleteVerts: number[];
  /** layer order: higher goes over lower (underwear 0 … coat 100) */
  zDepth: number;
}

const KEYS = ['name', 'obj_file', 'material'] as const;

/** an .mhclo file's header and vertex references; a line with one number hangs the vertex exactly on that one */
export const parseMhclo = (text: string): Mhclo => {
  const head: Record<string, string> = {};
  const scales: Mhclo['scales'] = {};
  const refs: Mhclo['refs'] = [];
  const deleteVerts: number[] = [];
  let section = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) {
      continue;
    }
    const parts = line.split(/\s+/);
    if (section === 'delete') {
      // numbers and ranges "100 - 200"
      const numbers = line.replace(/\s*-\s*/g, '-').split(/\s+/);
      if (numbers.every((entry) => /^\d+(-\d+)?$/.test(entry))) {
        for (const entry of numbers) {
          const [from, to = from] = entry.split('-').map(Number);
          for (let index = from; index <= to; index++) {
            deleteVerts.push(index);
          }
        }
        continue;
      }
      section = '';
    }
    if (section === 'verts') {
      const numbers = parts.map(Number);
      if (parts.length === 1 && Number.isInteger(numbers[0])) {
        refs.push({ v: [numbers[0], numbers[0], numbers[0]], w: [1, 0, 0], d: [0, 0, 0] });
        continue;
      }
      if (parts.length >= 9 && numbers.slice(0, 9).every(Number.isFinite)) {
        refs.push({
          v: [numbers[0], numbers[1], numbers[2]],
          w: [numbers[3], numbers[4], numbers[5]],
          d: [numbers[6], numbers[7], numbers[8]],
        });
        continue;
      }
      // another section (delete_verts …) ends the vertices
      section = '';
    }
    if (parts[0] === 'verts') {
      section = 'verts';
    } else if (parts[0] === 'delete_verts') {
      section = 'delete';
    } else if (parts[0] === 'z_depth') {
      head.z_depth = parts[1];
    } else if (/^[xyz]_scale$/.test(parts[0]) && parts.length >= 4) {
      scales[parts[0][0] as 'x' | 'y' | 'z'] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
    } else if ((KEYS as readonly string[]).includes(parts[0])) {
      head[parts[0]] = parts.slice(1).join(' ');
    }
  }
  return {
    name: head.name ?? '',
    objFile: head.obj_file ?? '',
    material: head.material ?? '',
    scales,
    refs,
    deleteVerts,
    zDepth: Number(head.z_depth ?? 50) || 50,
  };
};

export interface ObjMesh {
  /** x, y, z as in the file */
  vertices: Vec[];
  /** corner vertex numbers per face (from 0) */
  faces: number[][];
  /** u, v per corner per face, or null where the file gives none */
  faceUvs: (number[] | null)[];
}

/** an .obj's vertices, faces and texture coordinates (all groups) */
export const parseObjMesh = (text: string): ObjMesh => {
  const vertices: Vec[] = [];
  const coordinates: [number, number][] = [];
  const faces: number[][] = [];
  const faceUvs: (number[] | null)[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const parts = raw.trim().split(/\s+/);
    if (parts[0] === 'v' && parts.length >= 4) {
      vertices.push([Number(parts[1]), Number(parts[2]), Number(parts[3])]);
    } else if (parts[0] === 'vt' && parts.length >= 3) {
      coordinates.push([Number(parts[1]), Number(parts[2])]);
    } else if (parts[0] === 'f' && parts.length >= 4) {
      const corners = parts.slice(1).map((corner) => corner.split('/'));
      faces.push(corners.map(([vertex]) => Number(vertex) - 1));
      const uvs = corners.map(([, uv]) => coordinates[Number(uv) - 1]);
      faceUvs.push(uvs.every(Boolean) ? uvs.flat() : null);
    }
  }
  return { vertices, faces, faceUvs };
};

/**
 * The proxy's vertices on a shaped body, in the plugin's metres (Z up, facing −Y): `positionOf` gives a base vertex by
 * MakeHuman number. MakeHuman's axes x, y, z are the plugin's x, z, −y; the offsets are scaled by how far the scale
 * vertices are apart now against when the proxy was made.
 */
export const fitProxy = (mhclo: Mhclo, positionOf: (index: number) => Vec | undefined): Vec[] => {
  // MakeHuman's axis → the plugin's axis and sign
  const axes = { x: [0, 1], y: [2, 1], z: [1, -1] } as const;
  const factor = (axis: 'x' | 'y' | 'z') => {
    const scale = mhclo.scales[axis];
    const a = scale && positionOf(scale[0]),
      b = scale && positionOf(scale[1]);
    if (!scale || !a || !b || !scale[2]) {
      return 0.1; // decimetres to metres, unscaled
    }
    const [ours] = axes[axis];
    return Math.abs(a[ours] - b[ours]) / scale[2];
  };
  const scale = { x: factor('x'), y: factor('y'), z: factor('z') };
  return mhclo.refs.map(({ v, w, d }) => {
    const point: Vec = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const base = positionOf(v[k]);
      if (base && w[k]) {
        point[0] += base[0] * w[k];
        point[1] += base[1] * w[k];
        point[2] += base[2] * w[k];
      }
    }
    (['x', 'y', 'z'] as const).forEach((axis, k) => {
      const [ours, sign] = axes[axis];
      point[ours] += sign * d[k] * scale[axis];
    });
    return point;
  });
};

/**
 * The faces of a fitted mesh that lie on covered base vertices – a proxy's faces under clothes: a face goes when one of
 * its corners hangs mostly on a covered vertex
 */
export const coveredFaces = (mhclo: Mhclo, faces: number[][], covered: ReadonlySet<number>) => {
  if (!covered.size) {
    return new Set<number>();
  }
  // each proxy vertex's base vertex with the largest weight
  const main = mhclo.refs.map(({ v, w }) => v[w.indexOf(Math.max(...w))]);
  const gone = new Set<number>();
  faces.forEach((face, index) => {
    if (face.some((corner) => covered.has(main[corner]))) {
      gone.add(index);
    }
  });
  return gone;
};

// ---------------------------------------------------------------- .mhmat
export interface Mhmat {
  name: string;
  /** "#rrggbb" */
  color: string;
  opacity: number;
  /** 0 matt … 1 mirror, from its shininess */
  shininess: number;
  /** file names of its pictures, as written in it */
  diffuse?: string;
  normal?: string;
  bump?: string;
  transparent: boolean;
}

const hex = (rgb: number[]) =>
  '#' +
  rgb
    .slice(0, 3)
    .map((value) =>
      Math.round(Math.min(1, Math.max(0, value)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

/** an .mhmat's colour, opacity and pictures – the rest (shaders, litspheres) is MakeHuman's own renderer */
export const parseMhmat = (text: string): Mhmat => {
  const fields: Record<string, string[]> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/(#|\/\/).*$/, '').trim();
    if (line) {
      const [key, ...rest] = line.split(/\s+/);
      fields[key] = rest;
    }
  }
  const numbers = (key: string) => (fields[key] ?? []).map(Number).filter(Number.isFinite);
  const diffuse = numbers('diffuseColor');
  return {
    name: (fields.name ?? []).join(' '),
    color: diffuse.length >= 3 ? hex(diffuse) : '#ffffff',
    opacity: numbers('opacity')[0] ?? 1,
    shininess: Math.min(1, Math.max(0, numbers('shininess')[0] ?? 0.2)),
    diffuse: fields.diffuseTexture?.join(' '),
    normal: fields.normalmapTexture?.join(' '),
    bump: fields.bumpmapTexture?.join(' '),
    transparent: /^true$/i.test(fields.transparent?.[0] ?? ''),
  };
};

/** the name of a file a material or proxy refers to: "../materials/brown.mhmat" → "brown.mhmat" */
export const fileNameOf = (path: string) => path.replace(/\\/g, '/').split('/').pop() ?? path;

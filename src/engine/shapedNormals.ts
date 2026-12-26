// The normals of a mesh whose points are moved by shapes: each turns as far as the faces around it do, so soft edges stay
// soft and hard ones hard.

type Numbers = ArrayLike<number>;
/** some triangles, three corners each */
export interface NormalPart {
  positions: Numbers;
  normals: Numbers;
}

/** corners at one place whose normals differ by less than this are shaded as one */
const SAME = 0.9999;

/** the normal of a triangle, as long as twice its area, into three numbers at `at` – plain numbers, it runs for every frame */
const across = (points: Numbers, first: number, into: Float64Array, at: number) => {
  const ax = points[first],
    ay = points[first + 1],
    az = points[first + 2];
  const ux = points[first + 3] - ax,
    uy = points[first + 4] - ay,
    uz = points[first + 5] - az;
  const vx = points[first + 6] - ax,
    vy = points[first + 7] - ay,
    vz = points[first + 8] - az;
  into[at] = uy * vz - uz * vy;
  into[at + 1] = uz * vx - ux * vz;
  into[at + 2] = ux * vy - uy * vx;
};

/** turns a normal the shortest way that brings direction `from` to `to` (three numbers each at `at`) */
const turnNormal = (normal: Float32Array, corner: number, from: Float64Array, to: Float64Array, at: number) => {
  const long = Math.sqrt((from[at] ** 2 + from[at + 1] ** 2 + from[at + 2] ** 2) * (to[at] ** 2 + to[at + 1] ** 2 + to[at + 2] ** 2));
  const cos = (from[at] * to[at] + from[at + 1] * to[at + 1] + from[at + 2] * to[at + 2]) / long;
  // faces without an area have no direction; one turned right over has no shortest way
  if (!(long > 0) || cos < -0.999) {
    return;
  }
  const x = (from[at + 1] * to[at + 2] - from[at + 2] * to[at + 1]) / long;
  const y = (from[at + 2] * to[at] - from[at] * to[at + 2]) / long;
  const z = (from[at] * to[at + 1] - from[at + 1] * to[at]) / long;
  const nx = normal[corner],
    ny = normal[corner + 1],
    nz = normal[corner + 2];
  const along = (x * nx + y * ny + z * nz) / (1 + cos);
  normal[corner] = nx * cos + y * nz - z * ny + x * along;
  normal[corner + 1] = ny * cos + z * nx - x * nz + y * along;
  normal[corner + 2] = nz * cos + x * ny - y * nx + z * along;
};

/** the parts of one surface made ready: gives the normals of each part for its moved points */
export const shapedNormals = (parts: NormalPart[]) => {
  const byPlace = new Map<string, number[]>();
  /** a normal per group of corners shaded as one */
  const looks: number[] = [];
  const groups = parts.map(({ positions, normals }) =>
    Int32Array.from({ length: positions.length / 3 }, (_, corner) => {
      const c = corner * 3;
      const place = `${positions[c]} ${positions[c + 1]} ${positions[c + 2]}`;
      const here = byPlace.get(place) ?? [];
      byPlace.set(place, here);
      let group = here.find((g) => looks[g] * normals[c] + looks[g + 1] * normals[c + 1] + looks[g + 2] * normals[c + 2] > SAME);
      if (group === undefined) {
        group = looks.push(normals[c], normals[c + 1], normals[c + 2]) - 3;
        here.push(group);
      }
      return group;
    }),
  );
  const rest = new Float64Array(looks.length);
  /** the normal of each triangle at rest */
  const faces = parts.map(({ positions }, part) => {
    const own = new Float64Array(positions.length / 3);
    for (let at = 0; at < own.length; at += 3) {
      across(positions, at * 3, own, at);
      for (let k = 0; k < 9; k++) {
        rest[groups[part][at + ((k / 3) | 0)] + (k % 3)] += own[at + (k % 3)];
      }
    }
    return own;
  });

  return (moved: Numbers[]): Float32Array[] => {
    const sums = rest.slice();
    const changed = new Uint8Array(looks.length);
    const now = new Float64Array(3);
    parts.forEach(({ positions }, part) => {
      const points = moved[part];
      const own = faces[part];
      const of = groups[part];
      for (let at = 0; at < own.length; at += 3) {
        let k = at * 3;
        const end = k + 9;
        while (k < end && points[k] === positions[k]) {
          k++;
        }
        if (k === end) {
          continue;
        }
        across(points, at * 3, now, 0);
        for (let corner = at; corner < at + 3; corner++) {
          const group = of[corner];
          sums[group] += now[0] - own[at];
          sums[group + 1] += now[1] - own[at + 1];
          sums[group + 2] += now[2] - own[at + 2];
          changed[group] = 1;
        }
      }
    });
    return parts.map(({ normals }, part) => {
      const turned = new Float32Array(normals);
      groups[part].forEach((at, corner) => changed[at] && turnNormal(turned, corner * 3, rest, sums, at));
      return turned;
    });
  };
};

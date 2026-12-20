import * as THREE from 'three';

/**
 * Hair – and fur, brushes, grass: strips with a picture of many fine hairs, running down the picture from root to tip. On
 * the finer quality levels they shine the way hair does – a band of light across the strands, a second one in their own
 * colour beside it –, light comes through from behind, and every strip is drawn several times beside itself, so it looks
 * dense without the model getting heavier.
 */

/** a mesh being built, corner by corner – as far as more strands are concerned */
export interface StrandCorners {
  positions: number[];
  normals: number[];
  uvs: number[];
  frontColors: number[];
  backColors: number[];
  /** the model vertex of each corner */
  vertices: number[];
  /** per triangle */
  triangles: number[];
  opacities: number[];
  frontMaterials: (string | undefined)[];
  backMaterials: (string | undefined)[];
}

/** strips with more triangles are something else: the cap under the hair, a band */
const LONGEST_STRIP = 80;

/** numbers from 0 to 1, always the same for the same strand */
const chance = (strand: number, copy: number, which: number) => {
  let h = Math.imul(strand + 1, 374761393) ^ Math.imul(copy + 1, 668265263) ^ Math.imul(which + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

/** every strip of its own drawn `times` times: the others beside it, close together at the root, apart at the tip */
export const moreStrands = (mesh: StrandCorners, times: number) => {
  const root = new Map<number, number>();
  const find = (vertex: number): number => {
    let at = vertex;
    while (root.get(at) !== undefined && root.get(at) !== at) {
      at = root.get(at)!;
    }
    root.set(vertex, at);
    return at;
  };
  const count = mesh.triangles.length;
  for (let k = 0; k < count; k++) {
    const first = find(mesh.vertices[k * 3]);
    root.set(find(mesh.vertices[k * 3 + 1]), first);
    root.set(find(mesh.vertices[k * 3 + 2]), first);
  }
  const strips = new Map<number, number[]>();
  for (let k = 0; k < count; k++) {
    const strip = find(mesh.vertices[k * 3]);
    (strips.get(strip) ?? strips.set(strip, []).get(strip)!).push(k);
  }
  const point = (corner: number) => new THREE.Vector3().fromArray(mesh.positions, corner * 3);
  let number = 0;
  for (const triangles of strips.values()) {
    number++;
    if (triangles.length > LONGEST_STRIP) {
      continue;
    }
    const corners = triangles.flatMap((k) => [k * 3, k * 3 + 1, k * 3 + 2]);
    const down = corners.map((corner) => mesh.uvs[corner * 2 + 1]);
    const [high, low] = [Math.max(...down), Math.min(...down)];
    // the two corners at the root, left and right in the picture
    const top = corners.filter((_, n) => down[n] > high - 1e-4).sort((a, b) => mesh.uvs[a * 2] - mesh.uvs[b * 2]);
    const side = point(top[top.length - 1]).sub(point(top[0]));
    const out = new THREE.Vector3().fromArray(mesh.normals, top[0] * 3);
    const wide = side.length();
    side.normalize();
    for (let copy = 1; copy < times; copy++) {
      const aside = (chance(number, copy, 0) - 0.5) * 1.3 * wide;
      const away = (chance(number, copy, 1) - 0.35) * 0.45 * wide;
      const shift = side.clone().multiplyScalar(aside).addScaledVector(out, away);
      triangles.forEach((k, n) => {
        for (let corner = k * 3; corner < k * 3 + 3; corner++) {
          const along = high > low ? (high - down[n * 3 + (corner - k * 3)]) / (high - low) : 0;
          const by = 0.35 + 0.65 * along;
          for (let axis = 0; axis < 3; axis++) {
            mesh.positions.push(mesh.positions[corner * 3 + axis] + shift.getComponent(axis) * by);
            mesh.normals.push(mesh.normals[corner * 3 + axis]);
            mesh.frontColors.push(mesh.frontColors[corner * 3 + axis]);
            mesh.backColors.push(mesh.backColors[corner * 3 + axis]);
          }
          mesh.uvs.push(mesh.uvs[corner * 2], mesh.uvs[corner * 2 + 1]);
          mesh.vertices.push(mesh.vertices[corner]);
        }
        mesh.triangles.push(mesh.triangles[k]);
        mesh.opacities.push(mesh.opacities[k]);
        mesh.frontMaterials.push(mesh.frontMaterials[k]);
        mesh.backMaterials.push(mesh.backMaterials[k]);
      });
    }
  }
};

const HEADER = `/** the way the hairs run here, from root to tip */
vec3 s3dAlong;
/** every few hairs shine a little elsewhere */
float s3dHairShift;
vec3 s3dHairWay() {
  vec3 dx = dFdx(-vViewPosition); vec3 dy = dFdy(-vViewPosition);
  vec2 ux = dFdx(vMapUv); vec2 uy = dFdy(vMapUv);
  vec3 way = (dx * uy.x - dy * ux.x) * sign(ux.x * uy.y - ux.y * uy.x);
  return dot(way, way) > 0.0 ? normalize(way) : vec3(0.0, 1.0, 0.0);
}
#undef RE_Direct
void s3dHairDirect(const in IncidentLight light, const in vec3 position, const in vec3 normalHere, const in vec3 view, const in vec3 coat, const in PhysicalMaterial material, inout ReflectedLight reflected) {
  float facing = dot(normalHere, light.direction);
  // strands scatter light round themselves: no hard edge between the bright and the dark side
  float lit = clamp((facing + 0.35) / 1.35, 0.0, 1.0);
  vec3 half_ = normalize(light.direction + view);
  vec3 first = normalize(s3dAlong + normalHere * (0.12 + s3dHairShift * 0.13));
  vec3 second = normalize(s3dAlong + normalHere * (-0.16 + s3dHairShift * 0.13));
  float a = dot(first, half_); float b = dot(second, half_);
  float shine = pow(max(0.0, 1.0 - a * a), 90.0) * 0.08;
  float glow = pow(max(0.0, 1.0 - b * b), 22.0) * 0.28;
  float seen = smoothstep(-0.2, 0.5, facing);
  reflected.directSpecular += light.color * seen * (vec3(shine) + glow * material.diffuseContribution);
  float through = pow(clamp(-dot(light.direction, view), 0.0, 1.0), 4.0) * 0.5;
  reflected.directDiffuse += light.color * (lit + through) * BRDF_Lambert(material.diffuseContribution);
}
#define RE_Direct s3dHairDirect`;

const WAY = `s3dAlong = s3dHairWay();
s3dHairShift = fract(sin(floor(vMapUv.x * 260.0) * 91.7) * 4373.3) - 0.5;
{
  // what is mirrored from around runs across the strands as well
  vec3 view = normalize(vViewPosition);
  vec3 across = view - s3dAlong * dot(view, s3dAlong);
  if (dot(across, across) > 1e-4) { normal = normalize(mix(normal, normalize(across), 0.2)); }
}`;

/** lets a physically based material with a picture draw hair */
export const applyHair = (material: THREE.MeshStandardMaterial) => {
  // the edges of single hairs soft instead of cut
  material.alphaToCoverage = true;
  material.onBeforeCompile = (program) => {
    for (const [piece, more] of [
      ['#include <lights_physical_pars_fragment>', HEADER],
      ['#include <normal_fragment_maps>', WAY],
    ]) {
      if (!program.fragmentShader.includes(piece)) {
        console.error('Hair shading: not found in the shader:', piece);
      }
      program.fragmentShader = program.fragmentShader.replace(piece, `${piece}\n${more}`);
    }
  };
  material.customProgramCacheKey = () => 's3d-hair';
};

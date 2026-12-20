import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

/**
 * Skin, wax, leaves: materials light goes into. On the finer quality levels the edge between light and shadow turns
 * soft and reddish (`subsurface`), thin parts – an ear, the sides of the nose – glow with the light behind them, and the
 * surface gets pores, fine creases and changing gloss (`pores`) worked out at every point, without a picture. Both lie on
 * the shape at rest, so they go along when a skin is bent.
 */
export interface SkinLook {
  /** 0 … 1 */
  subsurface: number;
  /** 0 … 1 */
  pores: number;
}

/** how much is measured of what light goes through – behind more than this nothing glows (metres) */
const MOST = 0.05;

/**
 * How thick the body is under each corner (metres, at most 5 cm): the way through it from the point inwards, in the
 * middle of a few directions. Corners of the same vertex share it.
 */
export const thickness = (positions: number[], normals: number[], vertices: number[]): Float32Array => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const tree = new MeshBVH(geometry);
  const ray = new THREE.Ray();
  const point = new THREE.Vector3();
  const inwards = new THREE.Vector3();
  const aside = new THREE.Vector3();
  const across = new THREE.Vector3();
  const known = new Map<number, number>();
  const result = new Float32Array(vertices.length);
  vertices.forEach((vertex, corner) => {
    let value = known.get(vertex);
    if (value === undefined) {
      point.fromArray(positions, corner * 3);
      inwards.fromArray(normals, corner * 3).negate();
      aside.set(1, 0, 0);
      if (Math.abs(inwards.x) > 0.8) {
        aside.set(0, 1, 0);
      }
      aside.cross(inwards).normalize();
      across.crossVectors(inwards, aside);
      let sum = 0;
      // a little askew: in an even shape a straight ray meets a corner opposite, and slips through between its triangles
      for (const [x, y] of [
        [0.013, 0.007],
        [0.6, 0.05],
        [-0.6, -0.05],
        [-0.05, 0.6],
        [0.05, -0.6],
      ]) {
        ray.direction.copy(inwards).addScaledVector(aside, x).addScaledVector(across, y).normalize();
        ray.origin.copy(point).addScaledVector(inwards, 1e-4);
        const hit = tree.raycastFirst(ray, THREE.DoubleSide, 0, MOST);
        sum += hit ? Math.min(MOST, hit.distance) : MOST;
      }
      value = sum / 5;
      known.set(vertex, value);
    }
    result[corner] = value;
  });
  geometry.dispose();
  return result;
};

const VERTEX_HEADER = `attribute vec3 s3dRest; attribute float s3dThick;
varying vec3 vS3dRest; varying float vS3dThick;`;

const FRAGMENT_HEADER = `varying vec3 vS3dRest; varying float vS3dThick;
uniform float s3dSubsurface; uniform float s3dPores; uniform float s3dSunRange;
/** the normal without pores – light inside the skin does not see them */
vec3 s3dSmoothNormal;
/** light as it would come without the body itself in its way; below 0: as it is */
vec3 s3dFree = vec3(-1.0);
/** how much the pores swallow of the gloss */
float s3dGloss = 1.0;
/** … and of the light */
float s3dDeep = 0.0;
vec3 s3dHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
/** smooth noise (w, -1 … 1) and how it changes (xyz) */
vec4 s3dNoise(vec3 p) {
  vec3 cell = floor(p); vec3 f = p - cell;
  vec3 u = f * f * (3.0 - 2.0 * f); vec3 du = 6.0 * f * (1.0 - f);
  float a = s3dHash(cell).x, b = s3dHash(cell + vec3(1, 0, 0)).x, c = s3dHash(cell + vec3(0, 1, 0)).x, d = s3dHash(cell + vec3(1, 1, 0)).x;
  float e = s3dHash(cell + vec3(0, 0, 1)).x, g = s3dHash(cell + vec3(1, 0, 1)).x, h = s3dHash(cell + vec3(0, 1, 1)).x, i = s3dHash(cell + vec3(1, 1, 1)).x;
  float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + h, k6 = a - b - e + g, k7 = -a + b + c - d + e - g - h + i;
  return vec4(
    2.0 * du * vec3(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y),
    2.0 * (a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z) - 1.0
  );
}
/** pores and the creases between them: how the height changes (xyz) and how deep it is here (w, 0 … 1) */
vec4 s3dPits(vec3 p) {
  vec3 corner = floor(p - 0.5);
  float near = 9.0; float next = 9.0; vec3 toNear = vec3(0.0); vec3 toNext = vec3(0.0);
  for (int k = 0; k < 8; k++) {
    vec3 cell = corner + vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    vec3 to = cell + 0.15 + 0.7 * s3dHash(cell) - p;
    float far = dot(to, to);
    if (far < near) { next = near; toNext = toNear; near = far; toNear = to; } else if (far < next) { next = far; toNext = to; }
  }
  near = sqrt(near); next = sqrt(next);
  float pit = 1.0 - smoothstep(0.05, 0.32, near);
  float crease = 1.0 - smoothstep(0.0, 0.22, next - near);
  vec3 change = -toNear / max(near, 1e-3) * pit * (1.0 - pit) * 4.0 + (toNext / max(next, 1e-3) - toNear / max(near, 1e-3)) * crease * 0.35;
  return vec4(change, max(pit, crease * 0.4));
}
/** tilts a normal by a height's change along the surface – from the point's place in the view and at rest */
vec3 s3dTilted(vec3 normal, vec3 change) {
  vec3 dx = dFdx(-vViewPosition); vec3 dy = dFdy(-vViewPosition);
  vec3 r1 = cross(dy, normal); vec3 r2 = cross(normal, dx);
  float det = dot(dx, r1);
  vec3 gradient = sign(det) * (dot(change, dFdx(vS3dRest)) * r1 + dot(change, dFdy(vS3dRest)) * r2);
  return normalize(abs(det) * normal - gradient);
}`;

/** pores need the point – after the normal is known, before the light falls on it */
const PORES = `s3dSmoothNormal = normal;
{
  // what is finer than a pixel only flickers
  float pixel = length(fwidth(vS3dRest));
  float waves = s3dPores * (1.0 - smoothstep(0.3, 0.9, pixel / 0.006));
  float pits = s3dPores * (1.0 - smoothstep(0.3, 0.9, pixel / 0.0013));
  vec3 change = vec3(0.0);
  if (waves > 0.0) { change += s3dNoise(vS3dRest / 0.006).xyz * 0.055 * waves; }
  if (pits > 0.0) {
    vec4 pit = s3dPits(vS3dRest / 0.0013);
    change += pit.xyz * 0.32 * pits;
    s3dDeep = 0.3 * pit.w * pits;
    s3dGloss = 1.0 - 0.6 * pit.w * pits;
  }
  if (s3dPores > 0.0) {
    normal = s3dTilted(normal, change);
    // oilier here, drier there
    roughnessFactor = clamp(roughnessFactor + s3dPores * 0.1 * (s3dNoise(vS3dRest / 0.03).w + 0.5 * s3dNoise(vS3dRest / 0.009).w), 0.2, 1.0);
  }
}`;

/** takes the place of three.js' own for direct light: the same gloss, but light goes into the skin and comes out beside */
const LIGHT = `#undef RE_Direct
void s3dDirect(const in IncidentLight light, const in vec3 position, const in vec3 bumpy, const in vec3 view, const in vec3 coat, const in PhysicalMaterial material, inout ReflectedLight reflected) {
  ReflectedLight own = ReflectedLight(vec3(0.0), vec3(0.0), vec3(0.0), vec3(0.0));
  RE_Direct_Physical(light, position, bumpy, view, coat, material, own);
  reflected.directSpecular += own.directSpecular * s3dGloss;
  float facing = dot(s3dSmoothNormal, light.direction);
  // red has wandered past the pores, blue still shows them
  vec3 each = mix(vec3(facing), vec3(dot(bumpy, light.direction)), vec3(0.35, 0.7, 0.9));
  // blue stays where it falls in, red wanders furthest
  vec3 wander = s3dSubsurface * vec3(0.42, 0.16, 0.07);
  vec3 lit = clamp((each + wander) / (1.0 + wander), 0.0, 1.0);
  bool known = s3dFree.r >= 0.0;
  // past the edge of light the body is only in its own way: there the light counts as it is without it
  vec3 arriving = known ? mix(light.color, s3dFree, smoothstep(0.12, -0.02, facing)) : light.color;
  vec3 diffuse = lit * arriving;
  // through thin parts: an ear lets much red through, a finger a little
  vec3 through = exp(-vS3dThick * vec3(70.0, 230.0, 420.0));
  diffuse += through * s3dSubsurface * 0.55 * clamp(0.25 - facing, 0.0, 1.0) * (known ? s3dFree : light.color);
  reflected.directDiffuse += diffuse * BRDF_Lambert(material.diffuseContribution) * (0.97 - s3dDeep);
}
#define RE_Direct s3dDirect`;

/** replaces a piece of a shader – three.js changing it must not go unnoticed */
const swap = (source: string, piece: string, by: string) => {
  if (!source.includes(piece)) {
    console.error('Skin shading: not found in the shader:', piece);
  }
  return source.replace(piece, by);
};

/** the light loop of three.js, also asking how much sun comes without the body itself – from a little nearer to the sun */
const lightLoop = () => {
  const info = 'getDirectionalLightInfo( directionalLight, directLight );';
  const shadow = 'directionalLightShadow = directionalLightShadows[ i ];';
  return swap(
    swap(THREE.ShaderChunk.lights_fragment_begin, info, `${info}\ns3dFree = directLight.color;`),
    shadow,
    `${shadow}
		s3dFree *= receiveShadow ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] - vec4( 0.0, 0.0, ( min( vS3dThick, 0.03 ) + 0.006 ) / s3dSunRange, 0.0 ) ) : 1.0;`,
  );
};

/** lets a physically based material draw skin – its geometry needs `s3dRest` and `s3dThick`; `sunRange`: how deep the sun's shadow map reaches (metres) */
export const applySkin = (material: THREE.MeshStandardMaterial, look: SkinLook, sunRange: THREE.IUniform<number>) => {
  material.onBeforeCompile = (program) => {
    Object.assign(program.uniforms, { s3dSubsurface: { value: look.subsurface }, s3dPores: { value: look.pores }, s3dSunRange: sunRange });
    program.vertexShader = swap(program.vertexShader, '#include <common>', `#include <common>\n${VERTEX_HEADER}`);
    program.vertexShader = swap(
      program.vertexShader,
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvS3dRest = s3dRest; vS3dThick = s3dThick;',
    );
    let source = swap(program.fragmentShader, '#include <common>', `#include <common>`);
    source = swap(
      source,
      '#include <lights_physical_pars_fragment>',
      `#include <lights_physical_pars_fragment>\n${FRAGMENT_HEADER}\n${LIGHT}`,
    );
    source = swap(source, '#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${PORES}`);
    program.fragmentShader = swap(source, '#include <lights_fragment_begin>', lightLoop());
  };
  material.customProgramCacheKey = () => 's3d-skin';
};

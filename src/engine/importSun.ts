import * as THREE from 'three';
import type { ModelSettings } from '../core/document';
import type { Timeline } from './importRig';
import { channelTracks, sampleMoving } from './importSamples';
import { pluginSunState, sunDirection } from './sun';

type SunSettings = Pick<ModelSettings, 'shadowHour' | 'shadowMonth' | 'latitude' | 'north'>;
export interface ImportedSun {
  /** the time and the place at which the model's sun stands as the file's does, at its start */
  settings: SunSettings;
  /** frame by frame, if it wanders or changes its strength */
  states?: { hour: number; daylight: number }[];
}

/** the hours looked at – those the shadows panel offers */
const [FIRST_HOUR, LAST_HOUR, HOUR_STEP] = [5, 21, 0.25];
/** near enough to keep the place and the month of the model: cosine of a degree */
const NEAR = 1 - Math.cos(THREE.MathUtils.degToRad(1));
/** so many moments tell the path of a wandering sun */
const MOMENTS = 12;
/** how far a key may miss: hours, share */
const HOUR_OFF = 5e-3;
const SHARE_OFF = 2e-3;
const UP = new THREE.Vector3(0, 0, 1);

/** the sun of the model is never quite down – as `sunDirection` has it */
const raised = ({ x, y, z }: THREE.Vector3) => new THREE.Vector3(x, y, Math.max(z, 0.05)).normalize();

/** the hour at which the sun stands nearest to a direction, and how far it misses (1 − cosine) */
const nearestHour = (towards: THREE.Vector3, path: THREE.Vector3[], month: number, latitude: number, north: number, exact: boolean) => {
  // the path is that of a model whose north is the green axis
  const { x, y, z } = towards.clone().applyAxisAngle(UP, THREE.MathUtils.degToRad(north));
  let [best, dot] = [0, -1];
  path.forEach((at, k) => {
    const near = at.x * x + at.y * y + at.z * z;
    if (near > dot) {
      [best, dot] = [k, near];
    }
  });
  let hour = FIRST_HOUR + best * HOUR_STEP;
  for (let step = exact ? HOUR_STEP / 2 : 0; step > 1e-4; step /= 2) {
    for (const other of [hour - step, hour + step]) {
      const near = other < FIRST_HOUR || other > LAST_HOUR ? -1 : sunDirection(other, month, latitude, north).dot(towards);
      if (near > dot) {
        [hour, dot] = [other, near];
      }
    }
  }
  return { hour, off: 1 - dot };
};

const pathOf = (month: number, latitude: number) =>
  Array.from({ length: (LAST_HOUR - FIRST_HOUR) / HOUR_STEP + 1 }, (_, k) => sunDirection(FIRST_HOUR + k * HOUR_STEP, month, latitude, 0));

/**
 * The place, the month and north for which the sun passes these directions (towards it, z up): those the model has, as far
 * as they fit, then another month, then another latitude.
 */
export const fitSun = (directions: THREE.Vector3[], { shadowMonth, latitude, north }: SunSettings) => {
  const all = directions.map(raised);
  const some = all.filter((_, k) => k % Math.ceil(all.length / MOMENTS) === 0);
  const missed = (path: THREE.Vector3[], month: number, at: number, turned: number, exact: boolean) =>
    Math.max(...some.map((towards) => nearestHour(towards, path, month, at, turned, exact).off));
  const months = Array.from({ length: 12 }, (_, k) => k + 1).sort((a, b) => Math.abs(a - shadowMonth) - Math.abs(b - shadowMonth));
  const latitudes = Array.from({ length: 23 }, (_, k) => k * 6 - 66).sort((a, b) => Math.abs(a - latitude) - Math.abs(b - latitude));
  const tries = [
    () => [{ month: shadowMonth, latitude }],
    () => months.map((month) => ({ month, latitude })),
    () => latitudes.flatMap((at) => months.map((month) => ({ month, latitude: at }))),
  ];
  let found = { month: shadowMonth, latitude, north, off: Infinity };
  for (const places of tries) {
    const rough = places().map((place) => {
      const path = pathOf(place.month, place.latitude);
      let best = { ...place, path, north, off: missed(path, place.month, place.latitude, north, false) };
      for (let turned = 0; turned < 360; turned += 5) {
        const off = missed(path, place.month, place.latitude, turned, false);
        if (off < best.off) {
          best = { ...best, north: turned, off };
        }
      }
      return best;
    });
    for (const { path, ...place } of rough.sort((a, b) => a.off - b.off).slice(0, 12)) {
      place.off = missed(path, place.month, place.latitude, place.north, true);
      for (const step of [3, 2, 1, 1]) {
        for (const turned of [place.north - step, place.north + step]) {
          const off = missed(path, place.month, place.latitude, turned, true);
          if (off < place.off) {
            Object.assign(place, { north: turned, off });
          }
        }
      }
      if (place.off < found.off) {
        found = place;
      }
    }
    if (found.off < NEAR) {
      break;
    }
  }
  const path = pathOf(found.month, found.latitude);
  const turned = (found.north + 360) % 360;
  const hours = all.map((towards) => nearestHour(towards, path, found.month, found.latitude, turned, true).hour);
  return { settings: { shadowHour: hours[0], shadowMonth: found.month, latitude: found.latitude, north: turned }, hours };
};

/** The scene's strongest sun, placed by `conv`, as the sun of the model; it moves as in `playing`, or as in the first motion it moves in. */
export const readSun = (
  scene: THREE.Object3D,
  conv: THREE.Matrix4,
  playing: THREE.AnimationClip | undefined,
  { fps }: Timeline,
  settings: SunSettings,
): ImportedSun | null => {
  const suns: THREE.DirectionalLight[] = [];
  scene.traverse((object) => (object as THREE.DirectionalLight).isDirectionalLight && suns.push(object as THREE.DirectionalLight));
  const stateOf = (sun: THREE.Object3D) => ({
    // it shines along −z of its node
    towards: new THREE.Vector3(0, 0, 1).transformDirection(conv.clone().multiply(sun.matrixWorld)),
    strength: (sun as THREE.DirectionalLight).intensity,
  });
  const moving =
    suns.length && sampleMoving(scene, suns, playing, fps, stateOf, ({ towards, strength }) => [...towards.toArray(), strength]);
  const [strongest] = suns
    .map((sun, k) => (moving && moving[k]) || [stateOf(sun)])
    .map((states) => ({ states, peak: Math.max(...states.map(({ strength }) => strength)) }))
    .filter(({ peak }) => peak > 0)
    .sort((a, b) => b.peak - a.peak);
  if (!strongest) {
    return null;
  }
  const { states, peak } = strongest;
  const { settings: fitted, hours } = fitSun(
    states.map(({ towards }) => towards),
    settings,
  );
  if (states.length < 2) {
    return { settings: fitted };
  }
  return {
    settings: fitted,
    // files measure a sun in their own ways: at its strongest it is full daylight; the model dims a low sun by itself
    states: states.map(({ strength }, k) => ({
      hour: hours[k],
      daylight: Math.min(1, strength / peak / (pluginSunState(fitted, { hour: hours[k] }).strength || 1)),
    })),
  };
};

/** the sun's keys as the animation plugin has them */
export const sunTracks = (states: NonNullable<ImportedSun['states']>, start: number) =>
  channelTracks(
    ['hour', 'daylight'],
    states.map(({ hour, daylight }) => [hour, daylight]),
    start,
    (channel) => (channel ? SHARE_OFF : HOUR_OFF),
  );

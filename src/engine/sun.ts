import * as THREE from 'three';
import type { ModelSettings } from '../core/document';
import type { PluginSun } from './pluginLighting';

/** how bright the sun is at full daylight, as three.js and glTF count it (lux) */
export const SUNLIGHT = 2.6;

/** from the model towards the sun: x east, y north (the green axis, unless `north` turns it), z up */
export const sunDirection = (hour: number, month: number, latitude: number, north: number): THREE.Vector3 => {
  const lat = THREE.MathUtils.degToRad(latitude);
  const decl = THREE.MathUtils.degToRad(23.44) * Math.sin((2 * Math.PI * ((month - 1) * 30.4 + 15 - 81)) / 365);
  const hourAngle = THREE.MathUtils.degToRad((hour - 12) * 15);
  const alt = Math.asin(Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(hourAngle));
  const azimuth = Math.atan2(-Math.sin(hourAngle), Math.tan(decl) * Math.cos(lat) - Math.sin(lat) * Math.cos(hourAngle));
  // azimuth clockwise from north, as seen from above
  const x = Math.cos(alt) * Math.sin(azimuth),
    y = Math.cos(alt) * Math.cos(azimuth),
    z = Math.sin(alt);
  return new THREE.Vector3(x, y, Math.max(z, 0.05))
    .normalize()
    .applyAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(-north));
};

/** where a plugin's sun stands over a model and how bright it is (0 … 1): near the horizon it fades out, below it is gone */
export const pluginSunState = (
  { shadowHour, shadowMonth, latitude, north }: Pick<ModelSettings, 'shadowHour' | 'shadowMonth' | 'latitude' | 'north'>,
  { hour, month = shadowMonth, daylight = 1 }: PluginSun,
) => {
  const direction = sunDirection(hour ?? shadowHour, month, latitude, north);
  if (hour === undefined) {
    return { direction, strength: daylight };
  }
  const night = hour < 4 || hour > 22;
  return { direction, strength: night ? 0 : daylight * Math.min(1, Math.max(0, (direction.z - 0.05) / 0.2) + 0.15) };
};

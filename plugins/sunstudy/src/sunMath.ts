// Where the sun is, and the colour of an amount of sun – plain numbers, tested in test/sunMath.test.ts.
// The sun's place follows the app's own (src/engine/viewer.ts, sunDirection), so the study and the shadows agree.

export type Vec = [number, number, number];

/** the sun's declination in a month (1–12), at its middle – as the app's shadows take it */
const declination = (month: number) => ((23.44 * Math.PI) / 180) * Math.sin((2 * Math.PI * ((month - 1) * 30.4 + 15 - 81)) / 365);

/**
 * From the model towards the sun at an hour (solar time, 12 = noon) of a month: x east, y north (the green axis turned
 * by `north`, degrees clockwise seen from above), z up. Null while the sun is below the horizon.
 */
export const sunDirection = (hour: number, month: number, latitude: number, north: number): Vec | null => {
  const lat = (latitude * Math.PI) / 180;
  const decl = declination(month);
  const hourAngle = ((hour - 12) * 15 * Math.PI) / 180;
  const altitude = Math.asin(Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(hourAngle));
  if (altitude <= 0) {
    return null;
  }
  // azimuth clockwise from north, as seen from above
  const azimuth = Math.atan2(-Math.sin(hourAngle), Math.tan(decl) * Math.cos(lat) - Math.sin(lat) * Math.cos(hourAngle));
  const [x, y, z] = [Math.cos(altitude) * Math.sin(azimuth), Math.cos(altitude) * Math.cos(azimuth), Math.sin(altitude)];
  // turned about z by −north
  const turn = (-north * Math.PI) / 180;
  return [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn), z];
};

/** the hours of a day the study looks at: every `step` hours, in the middle of each step */
export const dayHours = (step: number) => Array.from({ length: Math.round(24 / step) }, (_, index) => (index + 0.5) * step);

/** how long the sun is up in a month's day (hours, to the step) */
export const daylight = (month: number, latitude: number, step: number) =>
  dayHours(step).filter((hour) => sunDirection(hour, month, latitude, 0)).length * step;

/** the colour of a share of the possible sun (0 … 1): blue (none) through green and yellow to red (all day) – r, g, b 0 … 1 */
export const sunColour = (share: number): Vec => {
  const hue = (1 - Math.min(1, Math.max(0, share))) * (240 / 360);
  // HSL with saturation 0.75 and lightness 0.5
  const [s, l] = [0.75, 0.5];
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + hue * 12) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
};

/**
 * Splits triangles (9 numbers each) until no side is longer than `longest` – finer points for the study's colours.
 * Stops splitting once `limit` triangles are reached, so a big model stays quick.
 */
export const subdivide = (triangles: number[], longest: number, limit = 60000): number[] => {
  let current = triangles;
  for (let round = 0; round < 12 && current.length / 9 < limit; round++) {
    const next: number[] = [];
    let split = false;
    for (let index = 0; index + 8 < current.length; index += 9) {
      const [a, b, c] = [0, 1, 2].map((corner) => current.slice(index + corner * 3, index + corner * 3 + 3));
      const side = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      if (Math.max(side(a, b), side(b, c), side(c, a)) <= longest || (current.length + next.length) / 9 >= limit * 1.5) {
        next.push(...a, ...b, ...c);
        continue;
      }
      split = true;
      const middle = (p: number[], q: number[]) => p.map((value, axis) => (value + q[axis]) / 2);
      const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
      next.push(...a, ...ab, ...ca, ...ab, ...b, ...bc, ...ca, ...bc, ...c, ...ab, ...bc, ...ca);
    }
    current = next;
    if (!split) {
      break;
    }
  }
  return current;
};

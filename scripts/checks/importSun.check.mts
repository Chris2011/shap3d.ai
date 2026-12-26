// The sun of an imported file: found again with the hour, the month and the place of the model. Run:
// node --experimental-strip-types scripts/checks/importSun.check.mts
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import type * as ThreeModule from 'three';
import type * as ImportSunModule from '../../src/engine/importSun.ts';
import type * as SunModule from '../../src/engine/sun.ts';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' });
const load = <T,>(path: string) => server.ssrLoadModule(path) as Promise<T>;
try {
  const THREE = await load<typeof ThreeModule>('three');
  const { fitSun, readSun } = await load<typeof ImportSunModule>('/src/engine/importSun.ts');
  const { sunDirection, pluginSunState } = await load<typeof SunModule>('/src/engine/sun.ts');
  const own = { shadowHour: 13.5, shadowMonth: 6, latitude: 48, north: 0 };
  const apart = (a: ThreeModule.Vector3, b: ThreeModule.Vector3) => THREE.MathUtils.radToDeg(a.angleTo(b));

  // the model's own sun: nothing but the hour changes
  const morning = fitSun([sunDirection(9.2, 6, 48, 0)], own).settings;
  assert.ok(Math.abs(morning.shadowHour - 9.2) < 0.01, `${morning.shadowHour}`);
  assert.deepEqual({ ...morning, shadowHour: 0 }, { ...own, shadowHour: 0 });

  // from anywhere, also straight from above and from the far south: at most some degrees off, the place stays if it can
  let slowest = 0;
  for (const [height, round, allowed] of [
    [40, 200, 1],
    [15, 10, 1],
    [85, 120, 4],
    [90, 0, 4],
    [-30, 90, 1],
  ]) {
    const towards = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - height), 0);
    const turned = new THREE.Vector3(towards.z, 0, towards.y).applyAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(round));
    const begin = performance.now();
    const { settings } = fitSun([turned], own);
    slowest = Math.max(slowest, performance.now() - begin);
    const wanted = new THREE.Vector3(turned.x, turned.y, Math.max(turned.z, 0.05)).normalize();
    const got = sunDirection(settings.shadowHour, settings.shadowMonth, settings.latitude, settings.north);
    assert.ok(apart(got, wanted) < allowed, `${height}° high, ${round}° round: ${apart(got, wanted)}° off`);
    assert.ok(height > 60 || settings.latitude === 48, 'the place stays');
    assert.ok(Number.isInteger(settings.north) && settings.north >= 0 && settings.north < 360, `north ${settings.north}`);
  }

  // a day in another month with another north, as a scene with y up: the path is found, its hours and its strength
  const there = { shadowHour: 12, shadowMonth: 10, latitude: 48, north: 130 };
  const FPS = 24;
  const hours = Array.from({ length: 49 }, (_, frame) => 8 + frame / 6);
  const states = hours.map((hour) => pluginSunState(there, { hour, daylight: hour < 12 ? 1 : 0.5 }));
  const scene = new THREE.Group();
  const lamp = new THREE.DirectionalLight(0xffffff, 1);
  lamp.position.set(0, 0, 0);
  lamp.name = 'Sun';
  const faint = new THREE.DirectionalLight(0xffffff, 0.1);
  scene.add(faint, lamp);
  const turns = states.flatMap(({ direction: { x, y, z } }) =>
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(x, z, -y)).toArray(),
  );
  const times = hours.map((_, frame) => frame / FPS);
  scene.animations = [
    new THREE.AnimationClip('Day', -1, [
      new THREE.QuaternionKeyframeTrack('Sun.quaternion', times, turns),
      new THREE.NumberKeyframeTrack(
        'Sun.intensity',
        times,
        states.map(({ strength }) => strength * 900),
      ),
    ]),
  ];
  scene.updateMatrixWorld(true);
  const conv = new THREE.Matrix4().makeRotationX(Math.PI / 2);
  const read = readSun(scene, conv, undefined, { fps: FPS } as Parameters<typeof readSun>[3], own)!;
  assert.equal(read.states!.length, hours.length);
  read.states!.forEach(({ hour, daylight }, frame) => {
    const got = pluginSunState(read.settings, { hour, daylight });
    assert.ok(apart(got.direction, states[frame].direction) < 1, `frame ${frame}: ${apart(got.direction, states[frame].direction)}° off`);
    const wanted = states[frame].strength / Math.max(...states.map(({ strength }) => strength));
    assert.ok(Math.abs(got.strength - wanted) < 0.03, `frame ${frame}: strength ${got.strength}, wanted ${wanted}`);
  });
  assert.equal(readSun(new THREE.Group(), conv, undefined, { fps: FPS } as Parameters<typeof readSun>[3], own), null);
  console.log(`importSun: ok, ${slowest.toFixed(0)} ms at most, ${JSON.stringify(read.settings)}`);
} finally {
  await server.close();
}

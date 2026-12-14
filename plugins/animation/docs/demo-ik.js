// Animation demo – inverse kinematics: the puppet's arms follow two balls. No turn is keyed on the arm bones; each arm
// is an IK chain (forearm and upper arm) that reaches for a ball, the elbows bending back towards two poles. Only the
// balls move. The right arm lets go halfway: its chain's weight is keyed from 1 to 0, so it falls back to rest.
s3d.clear();
s3d.animateClear();
s3d.animateScene({ fps: 24, start: 1, end: 96 });

s3d.material('Floor', '#dee2e6');
s3d.material('Wood', '#d9a066');
s3d.material('Joint', '#8d5a2b');
s3d.material('Ball', '#e8590c');

s3d.box([-2, -2, -0.1], 4, 4, 0.1, { name: 'Floor', material: 'Floor' });

const limb = (from, to, radius) => {
  s3d.cylinderBetween(from, to, radius, { material: 'Wood', segments: 12 });
  s3d.sphere(from, radius * 1.15, { material: 'Joint', segments: 12 });
};

// a body standing on a post, the arms hanging down (x = 1 on its left, it looks along −y)
const arms = {};
const puppet = s3d.group('Puppet', () => {
  limb([0, 0, 0], [0, 0, 0.95], 0.06);
  s3d.cylinderBetween([0, 0, 0.95], [0, 0, 1.42], 0.13, { endRadius: 0.17, material: 'Wood', segments: 16 });
  s3d.sphere([0, 0, 1.62], 0.13, { material: 'Wood', segments: 16 });
  for (const [name, side] of [
    ['L', 1],
    ['R', -1],
  ]) {
    const x = side * 0.24;
    arms[`upperarm.${name}`] = s3d.group(`upperarm.${name}`, () => {
      limb([x, 0, 1.42], [x, 0, 1.12], 0.035);
      arms[`forearm.${name}`] = s3d.group(`forearm.${name}`, () => {
        limb([x, 0, 1.12], [x, 0, 0.85], 0.03);
        s3d.sphere([x, 0, 0.81], 0.045, { material: 'Joint', segments: 12 });
      });
    });
  }
});
s3d.animateBone(puppet, { head: [0, 0, 0], tail: [0, 0, 1.42], name: 'body' });
for (const [name, side] of [
  ['L', 1],
  ['R', -1],
]) {
  const x = side * 0.24;
  s3d.animateBone(arms[`upperarm.${name}`], { head: [x, 0, 1.42], tail: [x, 0, 1.12] });
  s3d.animateBone(arms[`forearm.${name}`], { head: [x, 0, 1.12], tail: [x, 0, 0.85] });
}

// the targets: two balls, and behind the puppet two poles (small markers) the elbows point to
const ball = (name, at) => s3d.group(name, () => s3d.sphere(at, 0.06, { material: 'Ball', segments: 16 }));
ball('Ball left', [0, 0, 0]);
ball('Ball right', [0, 0, 0]);
s3d.group('Pole left', () => s3d.box([0.55, 0.6, 1.1], 0.04, 0.04, 0.04, { material: 'Joint' }));
s3d.group('Pole right', () => s3d.box([-0.59, 0.6, 1.1], 0.04, 0.04, 0.04, { material: 'Joint' }));

// the left ball circles in front of the puppet, the right one goes up and over its head
const around = [];
for (let frame = 1; frame <= 97; frame += 8) {
  const angle = ((frame - 1) / 96) * Math.PI * 2;
  around.push([frame, 0.35 + 0.15 * Math.cos(angle), -0.35, 1.15 + 0.2 * Math.sin(angle)]);
}
s3d.animateKeys(
  'Ball left',
  'x',
  around.map(([frame, x]) => [frame, x]),
);
s3d.animateKeys(
  'Ball left',
  'y',
  around.map(([frame, , y]) => [frame, y]),
);
s3d.animateKeys(
  'Ball left',
  'z',
  around.map(([frame, , , z]) => [frame, z]),
);
s3d.animateKeys('Ball right', 'x', [
  [1, -0.45],
  [48, -0.3],
]);
s3d.animateKeys('Ball right', 'y', [
  [1, -0.2],
  [48, -0.1],
]);
s3d.animateKeys('Ball right', 'z', [
  [1, 0.95],
  [48, 1.85],
]);

s3d.animateIk(puppet, 'arm.L', { tip: 'forearm.L', length: 2, target: 'Ball left', pole: 'Pole left' });
s3d.animateIk(puppet, 'arm.R', { tip: 'forearm.R', length: 2, target: 'Ball right', pole: 'Pole right' });
s3d.animateIk(puppet, 'arm.R', { weight: 1, frame: 56 });
s3d.animateIk(puppet, 'arm.R', { weight: 0, frame: 80 });

s3d.camera([2.2, -3.2, 1.9], [0, 0, 1.15]);
s3d.animatePlay({ frame: 30 });

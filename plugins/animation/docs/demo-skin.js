// Animation demo – a skin: one tube over two bones. The tube is a group of its own inside the rig, marked as a skin,
// so each of its points follows the bones nearest to it – near the elbow both, and the tube bends smoothly instead of
// breaking. The bones are moved by IK only: the forearm reaches for a ball that goes up and down.
s3d.clear();
s3d.animateClear();
s3d.animateScene({ fps: 24, start: 1, end: 96 });

s3d.material('Floor', '#dee2e6');
s3d.material('Skin', '#e0ac69');
s3d.material('Joint', '#8d5a2b');
s3d.material('Ball', '#e8590c');

s3d.box([-1, -1, -0.1], 2.6, 2, 0.1, { name: 'Floor', material: 'Floor' });

// a tube along x from a shoulder at height 1.2: rings every 5 cm, 16 sides each
const ring = (x, k, sides, radius) => {
  const angle = (k / sides) * Math.PI * 2;
  return [x, radius * Math.cos(angle), 1.2 + radius * Math.sin(angle)];
};
const tube = (from, to, radius) => {
  const sides = 16;
  const rings = Math.round((to - from) / 0.05);
  for (let r = 0; r < rings; r++) {
    const [x0, x1] = [from + ((to - from) * r) / rings, from + ((to - from) * (r + 1)) / rings];
    for (let k = 0; k < sides; k++) {
      s3d
        .face([ring(x0, k, sides, radius), ring(x0, k + 1, sides, radius), ring(x1, k + 1, sides, radius), ring(x1, k, sides, radius)])
        .material('Skin')
        .backMaterial('Skin');
    }
  }
};

let upper, fore;
const arm = s3d.group('Arm', () => {
  s3d.cylinderBetween([-0.05, 0, 0], [-0.05, 0, 1.1], 0.05, { material: 'Joint', segments: 12 });
  upper = s3d.group('upperarm', () => {
    s3d.sphere([0, 0, 1.2], 0.03, { material: 'Joint', segments: 8 });
    fore = s3d.group('forearm', () => s3d.sphere([0.5, 0, 1.2], 0.03, { material: 'Joint', segments: 8 }));
  });
  s3d.group('Sleeve', () => tube(-0.05, 1.0, 0.08));
});
s3d.animateBone(upper, { head: [0, 0, 1.2], tail: [0.5, 0, 1.2] });
s3d.animateBone(fore, { head: [0.5, 0, 1.2], tail: [1, 0, 1.2] });
s3d.animateSkin('Sleeve');

// the ball the hand reaches for, and a pole above that keeps the elbow up
s3d.group('Ball', () => s3d.sphere([0, 0, 0], 0.07, { material: 'Ball', segments: 16 }));
s3d.group('Pole', () => s3d.box([0.48, 0.3, 1.8], 0.04, 0.04, 0.04, { material: 'Joint' }));
s3d.animateKeys('Ball', 'x', [
  [1, 0.75],
  [48, 0.45],
  [96, 0.75],
]);
s3d.animateKeys('Ball', 'y', [
  [1, -0.2],
  [48, -0.35],
  [96, -0.2],
]);
s3d.animateKeys('Ball', 'z', [
  [1, 0.75],
  [48, 1.55],
  [96, 0.75],
]);
s3d.animateIk(arm, 'arm', { tip: 'forearm', length: 2, target: 'Ball', pole: 'Pole' });

s3d.camera([1.6, -2.4, 1.9], [0.45, 0, 1.1]);
s3d.animatePlay({ frame: 30 });

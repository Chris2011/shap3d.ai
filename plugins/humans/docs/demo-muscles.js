// Demo for the muscles (needs the Animation plugin too): two people with a skeleton and their muscles under a see-through
// skin – strands from origin to insertion that follow each body's shape. The left one bends an arm and a knee, and the
// muscles bend along.
s3d.clear();
s3d.animateClear();
s3d.animateScene({ fps: 24, start: 1, end: 24 });
const strong = s3d.human({ gender: 1, years: 30, muscle: 0.9, rig: true }, { at: [-0.45, 0, 0] });
const muscles = s3d.humanMuscles(strong.inst.id);
console.log(`${muscles.length} muscles`);
s3d.animatePose(strong.inst.id, 'Bent', {
  bones: { 'lowerarm01.L': [-70, 0, 0], 'upperleg01.R': [-50, 0, 0], 'lowerleg01.R': [70, 0, 0] },
  frame: 1,
});
const other = s3d.human({ gender: 0, years: 25, rig: true }, { at: [0.6, 0, 0] });
other.rotate(180, 'z', [0.6, 0, 0]); // seen from behind
s3d.humanMuscles(other.inst.id);
s3d.camera([0.3, -4, 1.3], [0.3, 0, 0.95]);
s3d.animatePlay({ frame: 1 });

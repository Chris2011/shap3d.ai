// Demo for the skeleton (needs the Animation plugin too): a woman with MakeHuman's 163 bones waves – two poses keyed in
// turn on her arm, the spine and head turned a little; her body bends with the bones by MakeHuman's skin weights.
s3d.clear();
s3d.animateClear();
s3d.animateScene({ fps: 24, start: 1, end: 48 });
const person = s3d.human({ gender: 0, years: 30, muscle: 0.5, weight: 0.45, look: { eyes: 'green' }, rig: true }, { at: [0, 0, 0] });
// her left arm up beside the head, the forearm swinging out and back
const arm = { 'upperarm01.L': [0, -75, 0], spine03: [0, 4, 0], head: [0, 0, 12], 'upperarm01.R': [0, -10, 0] };
s3d.animatePose(person, 'Wave out', { bones: { ...arm, 'lowerarm01.L': [0, -25, 0] } });
s3d.animatePose(person, 'Wave in', { bones: { ...arm, 'lowerarm01.L': [0, 15, 0] } });
for (let frame = 1, step = 0; frame <= 49; frame += 12, step++) {
  s3d.animatePose(person, step % 2 ? 'Wave in' : 'Wave out', { frame, interp: 'ease-in-out' });
}
s3d.camera([1.2, -3.2, 1.5], [0.15, 0, 1.05]);
s3d.animatePlay({ frame: 13 });

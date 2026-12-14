// Demo for lip sync (needs the Animation plugin too): three people with a skeleton say the same sentence, each a little
// later – at frame 30 one mouth is at "you" (U), one at "are" (AI), one at "how" (O). Play it to see them speak.
s3d.clear();
s3d.animateClear();
s3d.animateScene({ fps: 24, start: 1, end: 60 });
const speakers = [
  [1, -0.55, { gender: 1, years: 35, look: { eyes: 'blue' } }],
  [11, 0, { gender: 0, years: 28, african: 0.6, asian: 0.2, caucasian: 0.2, look: { eyes: 'brown' } }],
  [17, 0.55, { gender: 0.9, years: 55, asian: 0.7, caucasian: 0.3, look: { eyes: 'grey' } }],
];
for (const [frame, x, values] of speakers) {
  const person = s3d.human({ ...values, rig: true }, { at: [x, 0, 0] });
  s3d.humanSpeak(person.inst.id, 'Hello, how are you?', { frame });
}
s3d.camera([0, -2.1, 1.45], [0, -0.05, 1.42]);
s3d.animatePlay({ frame: 30 });

// Demo for facial expressions (needs the Animation plugin too): three women with a skeleton side by side – one smiles,
// one is surprised, one laughs – the plugin's expressions mixed from MakeHuman's face pose units, keyed at frame 1.
s3d.clear();
s3d.animateClear();
s3d.animateScene({ fps: 24, start: 1, end: 24 });
const faces = [
  ['smile', -0.55, { gender: 0, years: 30, look: { eyes: 'green' } }],
  ['surprised', 0, { gender: 0.1, years: 45, african: 0.7, asian: 0.1, caucasian: 0.2, look: { eyes: 'brown' } }],
  ['laugh', 0.55, { gender: 0, years: 22, african: 0.1, asian: 0.6, caucasian: 0.3, look: { eyes: 'grey' } }],
];
for (const [expression, x, values] of faces) {
  const person = s3d.human({ ...values, rig: true }, { at: [x, 0, 0] });
  s3d.humanExpression(person.inst.id, expression, { frame: 1 });
}
s3d.camera([0, -2.1, 1.45], [0, -0.05, 1.42]);
s3d.animatePlay({ frame: 1 });

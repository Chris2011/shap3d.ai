// Demo for facial expressions (needs the Animation plugin too): a woman with a skeleton smiles, is surprised, then
// laughs – three of the plugin's expressions keyed in turn, mixed from MakeHuman's face pose units.
s3d.clear();
s3d.animateClear();
s3d.animateScene({ fps: 24, start: 1, end: 72 });
const person = s3d.human({ gender: 0, years: 30, muscle: 0.5, weight: 0.45, look: { eyes: 'green' }, rig: true }, { at: [0, 0, 0] });
s3d.humanExpression(person.inst.id, 'neutral', { frame: 1 });
s3d.humanExpression(person.inst.id, 'smile', { frame: 24 });
s3d.humanExpression(person.inst.id, 'surprised', { frame: 48 });
s3d.humanExpression(person.inst.id, 'laugh', { frame: 72 });
s3d.camera([0.25, -0.75, 1.62], [0, 0, 1.56]);
s3d.animatePlay({ frame: 24 });

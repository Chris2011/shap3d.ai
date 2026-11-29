// Demo for the sections screenshot (npm run screenshots): a ring (a torus lying flat) cut into 6 mm layers across the
// blue axis – each plate a ring with its hole – selected, so the panel draws its cuts.
s3d.clear();
s3d.editor.model.name = 'Ring';
const ring = s3d.torus([0.12, 0.12, 0.04], 0.08, 0.04, { segments: 32, sides: 16 });
ring.inst.name = 'Ring';
s3d.editor.select([{ kind: 'instance', id: ring.inst.id }]);
s3d.slices({ axis: 'z', spacing: 0.006, width: 0.6, height: 0.4, gap: 0.005 });

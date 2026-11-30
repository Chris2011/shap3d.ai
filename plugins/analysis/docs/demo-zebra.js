// Demo for the zebra screenshot (npm run screenshots): the same parts with zebra stripes – they flow round the dome and
// the cup and jump at the block's edges.
s3d.clear();
s3d.editor.model.name = 'Gussteile';
s3d.cone([0, 0, 0], 0.035, 0.07, { endRadius: 0.028, segments: 48, name: 'Becher' });
s3d.box([0.08, -0.03, 0], 0.07, 0.06, 0.05);
s3d.sphere([0.24, 0, 0], 0.04, { segments: 32, name: 'Kuppel' });
s3d.analysis('zebra', { stripes: 10 });

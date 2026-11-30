// Demo for the analysis screenshot (npm run screenshots): three small moulded parts – a cup with sloped sides (enough
// draft), a block with straight walls (too little) and a dome – in the draft view, pulled up along z, at least 2°.
s3d.clear();
s3d.editor.model.name = 'Gussteile';
s3d.cone([0, 0, 0], 0.035, 0.07, { endRadius: 0.028, segments: 48, name: 'Becher' });
s3d.box([0.08, -0.03, 0], 0.07, 0.06, 0.05);
s3d.sphere([0.24, 0, 0], 0.04, { segments: 32, name: 'Kuppel' });
s3d.analysis('draft', { least: 2, pull: 'z' });

// Demo for the arched windows screenshot (npm run screenshots): a wall with a round-arched window, a flat segmental
// arch and a tall round arch with glazing bars – all set with s3d.opening({ arch }), the arched holes cut through the wall.
s3d.clear();
s3d.editor.model.name = 'Bogenfenster';
s3d.material('Putz', '#ebe4d6');
const wall = s3d.box([0, 0, 0], 6, 0.36, 3).material('Putz');

// a round arch (rise half the width), a segmental arch, and a tall round arch with three sashes and bars
s3d.opening(wall, { at: [1.2, 0, 1.5], width: 1.0, height: 1.6, sill: 0.9, sashes: 2, arch: 0.5 });
s3d.opening(wall, { at: [3, 0, 1.5], width: 1.26, height: 1.4, sill: 0.9, sashes: 2, barsAcross: 1, arch: 0.25 });
s3d.opening(wall, { at: [4.9, 0, 1.5], width: 1.2, height: 2.1, sill: 0.5, sashes: 3, operation: 'fixed', barsAcross: 2, arch: 0.6 });

// Demo for the arched openings screenshot (npm run screenshots): a wall with a round-arched window, a flat segmental
// arch, a tall round arch with glazing bars, an arched glazed double door and a round window above it – all set with
// s3d.opening({ arch, round }), the arched and round holes cut through the wall.
s3d.clear();
s3d.editor.model.name = 'Bogenfenster';
s3d.material('Putz', '#ebe4d6');
const wall = s3d.box([0, 0, 0], 8.4, 0.36, 3).material('Putz');

// a round arch (rise half the width), a segmental arch, and a tall round arch with three sashes and bars
s3d.opening(wall, { at: [1.2, 0, 1.5], width: 1.0, height: 1.6, sill: 0.9, sashes: 2, arch: 0.5 });
s3d.opening(wall, { at: [3, 0, 1.5], width: 1.26, height: 1.4, sill: 0.9, sashes: 2, barsAcross: 1, arch: 0.25 });
s3d.opening(wall, { at: [4.9, 0, 1.5], width: 1.2, height: 2.1, sill: 0.5, sashes: 3, operation: 'fixed', barsAcross: 2, arch: 0.6 });
// an arched double door, glazed
s3d.opening(wall, { at: [7.1, 0, 1], kind: 'door', width: 1.6, height: 2.5, sashes: 2, glazed: true, arch: 0.8 });
// a round window with a cross of glazing bars above the door
s3d.opening(wall, { at: [7.1, 0, 2.7], width: 0.4, sill: 2.56, round: true, barsAcross: 1, barsUpright: 1 });

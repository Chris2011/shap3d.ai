// Demo for the freeform screenshot (npm run screenshots): a box at every smoothing level from the cage (0) to 3, then a
// cylinder and a sphere – all made with s3d.freeform(), the same call the panel runs. The sphere is selected, so the
// panel shows its levels.
s3d.clear();
s3d.editor.model.name = 'Freiform';
[0, 1, 2, 3].forEach((level) => s3d.freeform('box', { at: [level * 0.55, 0, 0], width: 0.4, height: 0.4, level }));
s3d.freeform('cylinder', { at: [0.55, 0.8, 0], radius: 0.2, height: 0.5, level: 2 });
const ball = s3d.freeform('sphere', { at: [1.2, 0.8, 0], radius: 0.22, level: 3 });
s3d.editor.select([{ kind: 'instance', id: ball.inst.id }]);

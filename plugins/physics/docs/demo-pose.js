// Demo for the "Move joints" screenshot (npm run screenshots): a cabinet whose door hangs on a hinge (0° … 110°) and a
// drawer on a slider (0 … 0.35 m) – set by hand with s3d.physicsPose(), no simulation. A chair stands where the door
// swings: drag the door further open with the tool and the edges that cut into the chair turn red.
s3d.clear();
s3d.editor.model.name = 'Cabinet';
s3d.material('Oak', '#c8a06b');
s3d.material('Front', '#f1e3c8');

const cabinet = s3d.box([0, 0, 0], 0.8, 0.5, 1.2, { name: 'Cabinet', material: 'Oak' });
s3d.physicsBody(cabinet, { type: 'static' });

const door = s3d.box([0, -0.02, 0.45], 0.8, 0.02, 0.75, { name: 'Door', material: 'Front' });
s3d.physicsBody(door, { material: 'wood' });
s3d.physicsJoint(door, { kind: 'hinge', to: cabinet, at: [0, -0.02, 0.45], axis: [0, 0, -1], min: 0, max: 110 });
s3d.physicsPose(door, 70);

const drawer = s3d.box([0.02, -0.02, 0.05], 0.76, 0.02, 0.35, { name: 'Drawer', material: 'Front' });
s3d.physicsBody(drawer, { material: 'wood' });
s3d.physicsJoint(drawer, { kind: 'slider', to: cabinet, at: [0.4, -0.02, 0.2], axis: [0, -1, 0], min: 0, max: 0.35 });
s3d.physicsPose(drawer, 0.25);

const chair = s3d.box([-0.6, -0.9, 0], 0.4, 0.4, 0.8, { name: 'Chair', material: 'Oak' });
s3d.physicsBody(chair, { type: 'static' });

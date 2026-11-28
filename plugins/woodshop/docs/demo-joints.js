// Demo for the joints screenshot (npm run screenshots): a rail with a tenon beside the stile with its mortise, and two
// boards with finger joints cut the opposite way round, and a dovetail corner – all with s3d.joint().
s3d.clear();
s3d.editor.model.name = 'Holzverbindungen';
const board = (name, at, x, y, z) => {
  const group = s3d.box(at, x, y, z).material('Eiche hell');
  group.inst.name = name;
  s3d.board(group);
  return group;
};

// mortise and tenon: the rail's tenon (30 mm long, 8 mm thick) points at the stile's mortise
const rail = board('Riegel', [0, 0, 0.3], 0.5, 0.019, 0.1);
s3d.joint(rail, { at: [0.5, 0.0095, 0.35], kind: 'tenon', length: 0.03, thickness: 0.008, shoulder: 0.01 });
const stile = board('Pfosten', [0.6, -0.0105, 0], 0.08, 0.04, 0.7);
s3d.joint(stile, { at: [0.6, 0.0095, 0.35], kind: 'mortise', length: 0.08, thickness: 0.008, depth: 0.032 });

// a finger joint: five fingers and gaps, the second board starting with a gap
const left = board('Zarge links', [0, 0.25, 0], 0.4, 0.019, 0.15);
s3d.joint(left, { at: [0.4, 0.26, 0.075], kind: 'fingers', count: 5, depth: 0.019, startWithFinger: true });
const right = board('Zarge rechts', [0.5, 0.25, 0], 0.4, 0.019, 0.15);
s3d.joint(right, { at: [0.5, 0.26, 0.075], kind: 'fingers', count: 5, depth: 0.019, startWithFinger: false });

// a dovetail corner: three tails at 1:6 in the one board, the matching pins in the other
const tailBoard = board('Schwalben', [0, 0.6, 0], 0.3, 0.02, 0.14);
s3d.joint(tailBoard, { at: [0.29, 0.6, 0.07], kind: 'tails', count: 3, depth: 0.02, angle: 9.5 });
const pinBoard = board('Zinken', [0.38, 0.62, 0], 0.02, 0.3, 0.14);
s3d.joint(pinBoard, { at: [0.39, 0.62, 0.07], kind: 'pins', count: 3, depth: 0.02, angle: 9.5 });

// Demo for the scans screenshot (npm run screenshots): a room as a scan would bring it – an open shell of walls on a
// floor, a little tilted and lifted – levelled on three floor points with s3d.levelScan() and its floor plan taken at
// 1 m with s3d.floorPlan(). A real scan comes in with File › Import (OBJ, PLY, glTF).
s3d.clear();
s3d.editor.model.name = 'Raum-Scan';
s3d.material('Scan', '#c8b89a');
const [w, d, h, t] = [4, 3, 2.5, 0.12];
const scan = s3d.group('Scan', () => {
  s3d.rect([0, 0, 0], w, d).material('Scan');
  s3d.box([0, 0, 0], w, t, h, { group: false });
  s3d.box([0, d - t, 0], w, t, h, { group: false });
  s3d.box([0, t, 0], t, d - 2 * t, h, { group: false });
  s3d.box([w - t, t, 0], t, 1.2, h, { group: false });
  s3d.box([w - t, t + 2.1, 0], t, d - 2 * t - 2.1, h, { group: false });
});
scan.material('Scan');
// as it came from the phone: tilted 4° and 6°, lifted 0.3 m
scan.rotate(4, 'x', [0, 0, 0]);
scan.rotate(6, 'y', [0, 0, 0]);
scan.move([0.5, 0.5, 0.3]);
// three points on its floor (where the tilted floor lies now) – the tool takes them with three clicks
const floor = (x, y) => {
  const [ax, ay] = [(4 * Math.PI) / 180, (6 * Math.PI) / 180];
  const [y1, z1] = [y * Math.cos(ax), y * Math.sin(ax)];
  return [x * Math.cos(ay) + z1 * Math.sin(ay) + 0.5, y1 + 0.5, -x * Math.sin(ay) + z1 * Math.cos(ay) + 0.3];
};
s3d.levelScan(scan, floor(0.5, 0.5), floor(3.5, 0.5), floor(0.5, 2.5));
s3d.floorPlan(scan, 1);
// X-ray, so the floor plan inside the walls shows through
s3d.style({ xray: true });

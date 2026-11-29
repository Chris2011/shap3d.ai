// Demo for the exploded view screenshot (npm run screenshots): a small gearbox as one group of parts – housing, lid,
// shaft, two wheels and four screws – pulled apart with s3d.explode() (only in the view).
s3d.clear();
s3d.editor.model.name = 'Getriebe';
s3d.material('Gehäuse', '#9aa7b4');
s3d.material('Deckel', '#c9d3dc');
s3d.material('Welle', '#5f6b76');
s3d.material('Rad', '#d4a24c');
const gearbox = s3d.group('Getriebe', () => {
  const part = (name, handle) => {
    handle.inst.name = name;
    return handle;
  };
  part('Gehäuse', s3d.box([-0.3, -0.2, 0], 0.6, 0.4, 0.25).material('Gehäuse'));
  part('Deckel', s3d.box([-0.3, -0.2, 0.25], 0.6, 0.4, 0.04).material('Deckel'));
  part('Welle', s3d.cylinderBetween([-0.45, 0, 0.14], [0.45, 0, 0.14], 0.025).material('Welle'));
  part('Rad groß', s3d.cylinderBetween([-0.38, 0, 0.14], [-0.34, 0, 0.14], 0.12).material('Rad'));
  part('Rad klein', s3d.cylinderBetween([0.34, 0, 0.14], [0.38, 0, 0.14], 0.07).material('Rad'));
  for (const [x, y] of [
    [-0.25, -0.15],
    [0.25, -0.15],
    [-0.25, 0.15],
    [0.25, 0.15],
  ]) {
    part('Schraube', s3d.cylinder([x, y, 0.29], 0.012, 0.05).material('Welle'));
  }
});
s3d.explode(gearbox, 1);

// Demo for the sun study screenshot (npm run screenshots): a garden plot with a house, a garden shed and a tree-like
// block, the hours of sun on a day at the equinox (latitude 48°) – the house's shadow lies to the north.
s3d.clear();
s3d.editor.model.name = 'Garten';
s3d.editor.model.settings.latitude = 48;
s3d.rect([-4, -4, 0], 18, 16);
s3d.box([1, 4, 0], 6, 5, 3);
// the roof: a ridge along x
s3d.group('Dach', () => {
  s3d.box([1, 4, 3], 6, 5, 0.1, { group: false });
});
s3d.box([10, 0, 0], 2, 2, 2.2);
s3d.box([-2, 0, 0], 1, 1, 4);
s3d.sunHours(3);

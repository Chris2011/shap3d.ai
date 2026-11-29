// Demo for the decals screenshot (npm run screenshots): a bottle and a box, each with a label – drawn on a canvas here
// (scripts have no document: s3d.decalCanvas() gives the canvas), a picture file in the panel – put on with
// s3d.decal(): round the bottle's curve, flat on the box.
s3d.clear();
s3d.editor.model.name = 'Etiketten';
s3d.material('Glas', '#2f7d4f');
s3d.material('Karton', '#c9a46b');
s3d.cylinder([0, 0, 0], 0.04, 0.2, { segments: 48, material: 'Glas', name: 'Flasche' });
s3d.box([0.12, -0.03, 0], 0.12, 0.06, 0.18).material('Karton');

/** a label: a coloured field with a border and two lines of writing */
const label = (width, height, colour, title, line) => {
  const canvas = s3d.decalCanvas(width, height);
  const g = canvas.getContext('2d');
  g.fillStyle = colour;
  g.fillRect(0, 0, width, height);
  g.strokeStyle = '#fff';
  g.lineWidth = height / 20;
  g.strokeRect(g.lineWidth, g.lineWidth, width - 2 * g.lineWidth, height - 2 * g.lineWidth);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.font = `bold ${height / 3}px sans-serif`;
  g.fillText(title, width / 2, height * 0.5);
  g.font = `${height / 7}px sans-serif`;
  g.fillText(line, width / 2, height * 0.78);
  return canvas;
};

// round the bottle: 7 cm wide, seen from the front (−y)
s3d.decal(label(700, 400, '#c92a2a', 'Shap3D', 'Brause · 0,5 l'), [0, -0.04, 0.1], [0, -1, 0], { width: 0.07, name: 'Etikett' });
// flat on the box's front
s3d.decal(label(600, 600, '#1864ab', 'Müsli', 'Hafer & Honig'), [0.18, -0.03, 0.1], [0, -1, 0], { width: 0.09, name: 'Aufdruck' });

// Demo for the parts list screenshot (npm run screenshots): a small bookcase from oak boards and a white back panel, and a
// sheet with the model's parts list on it – the table counts equal boards (the two sides, the two shelves) in one row.
s3d.clear();
s3d.editor.model.name = 'Regal';
const t = 0.019;
const [width, depth, height] = [0.8, 0.3, 1.5];
const board = (name, at, w, d, h, material = 'Eiche hell') => {
  const group = s3d.box(at, w, d, h).material(material);
  group.inst.name = name;
  return group;
};
board('Seite', [0, 0, 0], t, depth, height);
board('Seite', [width - t, 0, 0], t, depth, height);
board('Deckel', [t, 0, height - t], width - 2 * t, depth, t);
board('Boden', [t, 0, 0.06], width - 2 * t, depth, t);
for (const z of [0.5, 0.95]) {
  board('Fachboden', [t, 0.01, z], width - 2 * t - 0.002, depth - 0.02, t);
}
board('Sockel', [t, 0.02, 0], width - 2 * t, t, 0.06);
board('Rückwand', [0, depth, 0], width, 0.004, height, 'Holz lackiert weiß');

// a sheet with a heading and the parts list (its rows come from the model whenever the sheet is drawn)
const sheet = {
  version: 1,
  pages: [
    {
      id: 'parts',
      name: 'Stückliste',
      size: 'A4',
      orientation: 'landscape',
      titleBlock: true,
      elements: [
        { id: 'heading', type: 'text', x: 20, y: 28, text: 'Regal – Stückliste', size: 7, bold: true },
        { id: 'list', type: 'parts', x: 20, y: 38, w: 200, size: 3.5 },
      ],
    },
  ],
};
s3d.editor.model.pluginData = { ...s3d.editor.model.pluginData, layout: sheet };

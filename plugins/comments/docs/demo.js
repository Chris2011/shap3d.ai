// Demo for the comments screenshot (npm run screenshots): a small house with three comments pinned to it – one with a
// reply, one done – all with s3d.comment(). The panel lists them; the first one is picked.
s3d.clear();
s3d.editor.model.name = 'Haus';
s3d.material('Putz', '#ebe4d6');
s3d.material('Dach', '#9c4a3c');
s3d.box([0, 0, 0], 7, 5, 2.7).material('Putz');
s3d.polyhedron(
  [
    [0, 0, 2.7],
    [7, 0, 2.7],
    [7, 5, 2.7],
    [0, 5, 2.7],
    [0, 2.5, 4.4],
    [7, 2.5, 4.4],
  ],
  [
    [0, 1, 5, 4],
    [2, 3, 4, 5],
    [1, 2, 5],
    [3, 0, 4],
    [0, 3, 2, 1],
  ],
  { material: 'Dach' },
);

s3d.comment('Fenster hier – reicht 1,26 m Breite für die Küche?', { at: [3.6, 0, 1.5], replies: ['Ja, Brüstung 90 cm'] });
s3d.comment('Dachüberstand vorne fehlt noch (40 cm).', { at: [3.5, 1.25, 3.55] });
s3d.comment('Sockel in Anthrazit', { at: [7, 2.5, 0.25], resolved: true });

// Demo for the parametric components screenshot (npm run screenshots): two copies of a parametric shelf – changing the
// boards to 6 rebuilds both, as the panel does – and an own component made right here: a plinth whose width is a
// parameter.
s3d.clear();
s3d.editor.model.name = 'Parametrisch';
s3d.material('Eiche', '#c8a06b');
s3d.material('Weiß', '#f1f3f5');

const shelfSpec = [
  { name: 'width', label: 'parametric.params.width', type: 'length', default: 0.8, min: 0.2, max: 4 },
  { name: 'depth', label: 'parametric.params.depth', type: 'length', default: 0.3, min: 0.1, max: 1 },
  { name: 'height', label: 'parametric.params.height', type: 'length', default: 1.8, min: 0.3, max: 3 },
  { name: 'boards', label: 'parametric.params.boards', type: 'count', default: 5, min: 2, max: 15 },
  { name: 'material', label: 'parametric.params.material', type: 'material', default: '' },
];
const buildShelf = (p) => {
  const t = 0.019;
  const paint = (part) => (p.material ? part.material(p.material) : part);
  paint(s3d.box([0, 0, 0], t, p.depth, p.height));
  paint(s3d.box([p.width - t, 0, 0], t, p.depth, p.height));
  for (let board = 0; board < p.boards; board++) {
    paint(s3d.box([t, 0, (board * (p.height - t)) / (p.boards - 1)], p.width - 2 * t, p.depth, t));
  }
};
const shelf = s3d.parametric('Regal', shelfSpec, buildShelf, { material: 'Eiche' });
// a second copy of the same component, beside it
const copy = s3d.editor.entities.addInstance(shelf.inst.definition, shelf.inst.matrix.clone().setPosition(1, 0, 0), '');
// six boards: built again – both copies follow
s3d.parametricRebuild(copy.id, { boards: 6, material: 'Eiche' }, buildShelf);

// an own one: a plinth
const plinth = s3d.parametric('Sockel', [{ name: 'width', label: 'Breite', type: 'length', default: 1.2, min: 0.2, max: 3 }], (p) => {
  s3d.box([0, 0, 0], p.width, 0.5, 0.4).material('Weiß');
});
plinth.moveTo([2.4, 0.4, 0]);
s3d.editor.select([{ kind: 'instance', id: shelf.inst.id }]);

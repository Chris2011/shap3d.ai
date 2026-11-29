// Demo for the basic shapes screenshot (npm run screenshots): every shape of the catalog in two rows, all built with
// s3d.shape() – the same scripts the catalog places with a click.
s3d.clear();
s3d.editor.model.name = 'Grundkörper';
s3d.shape('cylinder', { at: [0, 0, 0], radius: 0.2, height: 0.5 });
s3d.shape('sphere', { at: [0.6, 0, 0], radius: 0.22 });
s3d.shape('dome', { at: [1.2, 0, 0], radius: 0.22 });
s3d.shape('cone', { at: [1.8, 0, 0], radius: 0.2, height: 0.5 });
s3d.shape('pyramid', { at: [2.4, 0, 0], edge: 0.4, height: 0.45 });
s3d.shape('wedge', { at: [0, 1, 0], width: 0.4, depth: 0.4, height: 0.3 });
s3d.shape('torus', { at: [0.65, 1, 0], ring: 0.2, pipe: 0.06 });
s3d.shape('tube', { at: [1.3, 1, 0], outer: 0.2, inner: 0.15, height: 0.45 });
s3d.shape('barrel', { at: [1.95, 1, 0], width: 0.4, length: 0.6 });
s3d.shape('gear', { at: [2.55, 1, 0], teeth: 24, module: 0.012, thickness: 0.06, bore: 0.06 });

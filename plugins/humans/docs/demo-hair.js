// Demo for hair of the plugin's own: five people side by side with the five styles – buzz cut, short, bob with a fringe,
// long and curly –, each in another colour. Nothing is downloaded: the strands grow from the scalp by the settings.
s3d.clear();
const people = [
  [{ gender: 1, years: 35 }, { style: 'buzz', colour: '#1c1613' }],
  [{ gender: 1, years: 28 }, { style: 'short', colour: '#6a4126' }],
  [{ gender: 0, years: 45 }, { style: 'bob', colour: '#8c3b1c' }],
  [{ gender: 0, years: 25 }, { style: 'long', colour: '#d9b676' }],
  [{ gender: 0, years: 30, african: 1, asian: 0, caucasian: 0 }, { style: 'curly', colour: '#1c1613' }],
];
people.forEach(([values, hair], k) => s3d.human({ ...values, height: 0.5, hair }, { at: [k * 0.45, (k % 2) * 0.45, 0] }));
s3d.camera([1.62, -3.0, 1.75], [1.52, 0.2, 1.38]);

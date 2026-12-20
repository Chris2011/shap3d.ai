// Demo for skin: three faces of different origins close up, drawn with the app's finest quality – lips, cheeks and ears
// have more colour, the edge between light and shadow is soft and reddish, thin parts glow, and from near there are pores.
s3d.clear();
const people = [
  [
    { gender: 1, years: 45, african: 0, asian: 0, caucasian: 1, look: { eyes: 'blue' } },
    { style: 'buzz', beard: 'stubble', colour: '#6a4126', brows: 0.5 },
  ],
  [
    { gender: 0, years: 28, african: 1, asian: 0, caucasian: 0 },
    { style: 'buzz', colour: '#1c1613', brows: 0.4 },
  ],
  [
    { gender: 0, years: 30, african: 0, asian: 1, caucasian: 0 },
    { style: 'ponytail', colour: '#1c1613', brows: 0.35 },
  ],
];
people.forEach(([values, hair], k) =>
  s3d
    .human({ ...values, height: 0.5, hair }, { at: [k * 0.36, (k % 2) * 0.22, 0] })
    .rotate(18 - k * 18, 'z', [k * 0.36, (k % 2) * 0.22, 0]),
);
s3d.shadows(true, 10);
s3d.quality('ultra');
s3d.camera([0.66, -1.5, 1.62], [0.66, 0.1, 1.58]);

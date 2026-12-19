// Demo for beards, eyebrows and the ponytail of the Humans plugin: stubble, moustache, goatee, a full beard under a bald
// head and a woman with a ponytail, all with eyebrows. Nothing is downloaded: the hairs grow from the skin by the settings.
s3d.clear();
const people = [
  [{ gender: 1, years: 28 }, { style: 'short', beard: 'stubble', colour: '#3b2417', brows: 0.5 }],
  [{ gender: 1, years: 50 }, { style: 'buzz', beard: 'moustache', colour: '#1c1613', brows: 0.7 }],
  [{ gender: 0, years: 25 }, { style: 'ponytail', colour: '#a8743d', brows: 0.3 }],
  [{ gender: 1, years: 35 }, { style: 'short', beard: 'goatee', colour: '#8c3b1c', brows: 0.5 }],
  [{ gender: 1, years: 60 }, { style: 'bald', beard: 'full', beardLength: 0.09, colour: '#b9b6b2', brows: 0.8 }],
];
// three in front, two behind them on higher ground
const places = [[0, 0, 0], [0.25, 0.5, 0.36], [0.5, 0, 0], [0.75, 0.5, 0.36], [1, 0, 0]];
people.forEach(([values, hair], k) => {
  const person = s3d.human({ ...values, height: 0.5, hair }, { at: places[k] });
  // the ponytail shows from the side
  if (hair.style === 'ponytail') {
    person.rotate(70, 'z', places[k]);
  }
});
s3d.camera([0.86, -2.2, 1.75], [0.86, 0.2, 1.68]);

// Demo for swinging hair (needs the Animation plugin too): a woman with a ponytail and one with long hair turn their heads
// from side to side, a man with a long beard nods – hair and beard have bones of their own and swing with the motion.
s3d.clear();
s3d.animateClear();
s3d.animateScene({ fps: 24, start: 1, end: 60 });
const people = [
  [{ gender: 0, years: 25 }, { style: 'ponytail', length: 0.4, colour: '#a8743d', brows: 0.3 }, [0, 0, 60], [0, 0, -60]],
  [{ gender: 0, years: 30 }, { style: 'long', length: 0.5, colour: '#3b2417', brows: 0.3 }, [0, 12, 55], [0, -12, -55]],
  [
    { gender: 1, years: 60 },
    { style: 'bald', beard: 'full', beardLength: 0.22, colour: '#b9b6b2', brows: 0.7 },
    [20, 0, 35],
    [-15, 0, -35],
  ],
];
people.forEach(([values, hair, one, other], k) => {
  const person = s3d.human({ ...values, height: 0.5, hair, rig: true }, { at: [k * 0.5, 0, 0] });
  // the ponytail shows from the side
  if (hair.style === 'ponytail') {
    person.rotate(80, 'z', [0, 0, 0]);
  }
  s3d.animatePose(person, 'One way', { bones: { head: one } });
  s3d.animatePose(person, 'Other way', { bones: { head: other } });
  for (let frame = 1, step = 0; frame <= 49; frame += 12, step++) {
    s3d.animatePose(person, step % 2 ? 'Other way' : 'One way', { frame, interp: 'ease-in-out' });
  }
  s3d.humanHairSwing(person.inst.id, { softness: 0.6 });
});
s3d.camera([1.05, -2.5, 1.5], [1.05, 0.2, 1.36]);
s3d.animatePlay({ frame: 20 });

// Demo for the anatomy tool (Explore the anatomy in the Humans panel; needs the Animation plugin too): a man with his
// muscles shown lifts his fist. Point at a muscle or bone for its name, click to keep it marked.
s3d.clear();
s3d.animateClear();
s3d.animateScene({ fps: 24, start: 1, end: 48 });
const person = s3d.human({ gender: 1, years: 30, muscle: 1, weight: 0.4, rig: true });
s3d.humanMuscles(person.inst.id);
const [hand] = s3d.humanIk(person.inst.id);
const [x, y, z] = hand.at;
const keys = (name, from, to) =>
  ['x', 'y', 'z'].forEach((channel, k) =>
    s3d.animateKeys(name, channel, [
      [1, from[k]],
      [24, to[k]],
      [48, from[k]],
    ]),
  );
keys(hand.name, hand.at, [x - 0.12, y + 0.12, z + 0.5]);
// the marker the elbow points to: out to the side
keys(`${hand.name} pole`, [x + 0.5, y + 0.3, z + 0.2], [x + 0.9, y + 0.2, z + 0.2]);
s3d.camera([0.1, -1.9, 1.5], [0, 0, 1.35]);
s3d.animatePlay({ frame: 24 });

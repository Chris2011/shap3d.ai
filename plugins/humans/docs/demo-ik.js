// Demo for IK at hands and feet (needs the Animation plugin too): a human with a skeleton gets a ball at each hand and
// foot. Only the balls are keyed – the left hand reaches up and forward, the right knee lifts – the arm and leg follow,
// bending at the elbow and knee only, the elbow back and the knee forward.
s3d.clear();
s3d.animateClear();
s3d.animateScene({ fps: 24, start: 1, end: 48 });
const person = s3d.human({ gender: 0, years: 25, rig: true });
const [handLeft, , , footRight] = s3d.humanIk(person.inst.id);
// a ball's keys x, y, z are where it is: from there to there
const move = (ball, by) =>
  ['x', 'y', 'z'].forEach((channel, k) =>
    s3d.animateKeys(ball.name, channel, [
      [1, ball.at[k]],
      [48, ball.at[k] + by[k]],
    ]),
  );
move(handLeft, [-0.15, -0.15, 0.3]);
move(footRight, [0, -0.25, 0.4]);
s3d.camera([2.4, -3.0, 1.5], [0, 0, 1.0]);
s3d.animatePlay({ frame: 48 });

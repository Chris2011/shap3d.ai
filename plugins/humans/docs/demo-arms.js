// Demo for the arms' joints (needs the Animation plugin too): the arms' limits are about each bone's own axes, as it
// hangs slanted. Asked for: the left arm 90° forward with the elbow bent 90° – both allowed; the right arm 170° up
// sideways and its elbow 90° backwards – the shoulder stops with the arm straight up, the elbow stays straight.
s3d.clear();
s3d.animateClear();
s3d.animateScene({ fps: 24, start: 1, end: 24 });
const person = s3d.human({ gender: 1, years: 30, rig: true });
s3d.animatePose(person.inst.id, 'Arms', {
  bones: {
    'upperarm01.L': [-90, 0, 0],
    'lowerarm01.L': [-90, 0, 0],
    'upperarm01.R': [0, 170, 0],
    'lowerarm01.R': [90, 0, 0],
  },
  frame: 1,
});
s3d.camera([2.2, -3.2, 1.5], [0, 0, 1.2]);
s3d.animatePlay({ frame: 1 });

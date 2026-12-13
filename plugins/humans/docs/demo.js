// Demo for the humans screenshot (npm run screenshots): four people side by side – a woman, a tall muscular man, an
// older heavier man with a square head, a hooked nose and a belly from the detail sliders, and a child – the woman
// selected, so the panel shows her sliders.
s3d.clear();
s3d.editor.model.name = 'Menschen';
const woman = s3d.human(
  { gender: 0, years: 30, muscle: 0.5, weight: 0.45, height: 0.45, african: 0.15, asian: 0.15, caucasian: 0.7, look: { eyes: 'green' } },
  { at: [0, 0, 0] },
);
s3d.human({ gender: 1, years: 28, muscle: 0.8, weight: 0.55, height: 0.62, african: 0.8, asian: 0.1, caucasian: 0.1 }, { at: [1.2, 0, 0] });
s3d.human(
  {
    gender: 1,
    years: 64,
    muscle: 0.35,
    weight: 0.8,
    height: 0.45,
    african: 0.05,
    asian: 0.75,
    caucasian: 0.2,
    modifiers: { 'head/head-square': 0.7, 'nose/nose-hump-decr|incr': 0.8, 'stomach/stomach-pregnant-decr|incr': 0.5 },
  },
  { at: [2.4, 0, 0] },
);
s3d.human({ gender: 0.3, years: 7, african: 0.2, asian: 0.2, caucasian: 0.6 }, { at: [3.5, 0, 0] });
s3d.editor.select([{ kind: 'instance', id: woman.inst.id }]);

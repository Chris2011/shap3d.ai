// Lip sync: the mouth shapes of speech (visemes, after Preston Blair's set as Papagayo and Moho use it), each mixed
// from MakeHuman's face pose units, and a text read letter by letter into a row of them over time. Pure data.

/** visemes as unit weights – rest is the closed, relaxed mouth */
export const VISEMES: Record<string, Record<string, number>> = {
  rest: {},
  MBP: { lowerLipUp: 0.6, UpperLipForward: 0.2 },
  AI: { JawDrop: 0.6, MouthLeftPullSide: 0.2, MouthRightPullSide: 0.2 },
  E: { JawDrop: 0.25, MouthLeftPullSide: 0.6, MouthRightPullSide: 0.6, UpperLipUp: 0.2 },
  O: { JawDrop: 0.45, LipsKiss: 0.5 },
  U: { JawDrop: 0.15, LipsKiss: 0.9 },
  WQ: { JawDrop: 0.1, LipsKiss: 1 },
  FV: { JawDrop: 0.1, lowerLipBackward: 0.7, lowerLipUp: 0.3, UpperLipUp: 0.3 },
  L: { JawDrop: 0.35, TonguePointUp: 0.8, TongueUp: 0.5 },
  etc: { JawDrop: 0.2, MouthLeftPullSide: 0.3, MouthRightPullSide: 0.3 },
};

// i18n-ignore-start – letters, not text
/** letter groups and their viseme – longer groups first, so "sch", "th", "oo" win over their letters */
const SOUNDS: [RegExp, string][] = [
  [/^(sch|tsch|ch|sh|th|ng|ck|qu)/, 'etc'],
  [/^(oo|ou|ue|ü|u)/, 'U'],
  [/^(ee|ie|ei|ai|ay|ä|e|y)/, 'E'],
  [/^(au|aw|a|i|j)/, 'AI'],
  [/^(oa|oe|ö|o)/, 'O'],
  [/^(ph|[fv])/, 'FV'],
  [/^[mbp]/, 'MBP'],
  [/^[wq]/, 'WQ'],
  [/^l/, 'L'],
  [/^[cdghknrstxzß]/, 'etc'],
];
// i18n-ignore-end

/** the visemes of a text, one per sound: a pause (space, punctuation) closes the mouth, repeats merge */
export const visemesOf = (text: string) => {
  const result: string[] = [];
  let rest = text.toLowerCase();
  while (rest) {
    const found = SOUNDS.map(([pattern, viseme]) => [pattern.exec(rest)?.[0], viseme] as const).find(([match]) => match);
    const viseme = found ? found[1] : 'rest';
    rest = rest.slice(found?.[0]?.length ?? 1);
    if (result[result.length - 1] !== viseme) {
      result.push(viseme);
    }
  }
  return result;
};

/**
 * the viseme at each frame for a text spoken at `rate` sounds a second (fps frames a second): every sound holds at
 * least one frame, the mouth starts and ends at rest.
 */
export const lipSyncFrames = (text: string, fps = 24, rate = 12) => {
  const frames: string[] = ['rest'];
  const step = Math.max(1, fps / Math.max(1, rate));
  let time = 0;
  for (const viseme of [...visemesOf(text), 'rest']) {
    time += step;
    while (frames.length < Math.round(time) + 1) {
      frames.push(viseme);
    }
  }
  return frames;
};

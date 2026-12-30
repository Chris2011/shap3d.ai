import type { MouthShape } from './tedMouth';

/** Ted's lip sync: a text read letter by letter into the shapes his mouth takes, one after another. His voice: voice.ts. */

const SHAPES = {
  rest: {},
  M: { press: 1 },
  A: { open: 0.75, bare: 0.3 },
  E: { open: 0.3, wide: 0.8, bare: 0.6 },
  O: { open: 0.5, round: 0.6 },
  U: { open: 0.2, round: 1 },
  F: { open: 0.12, tuck: 1, bare: 0.5 },
  L: { open: 0.35, bare: 0.3, tongue: 1 },
  /** sh: teeth close, lips forward */
  SH: { open: 0.12, round: 0.55, bare: 0.7 },
  /** all others: spoken behind teeth that hardly part */
  S: { open: 0.14, wide: 0.3, bare: 0.5 },
} satisfies Record<string, MouthShape>;
export type Sound = keyof typeof SHAPES;

// i18n-ignore-start – letters, not text
/** the first that fits wins, so groups of letters stand before their letters; accents are taken off before */
const SOUNDS: [RegExp, Sound | null][] = [
  [/^[.!?;:…–؟؛]+/, 'rest'],
  [/^[,،]/, 'rest'],
  [/^(tsch|sch|sh|ch|ج|ش)/, 'SH'],
  [/^(eau|au|ou|oo|ow)/, 'O'],
  [/^(qu|u|w|و|ؤ)/, 'U'],
  [/^(ei|ai|ay|a|ا|آ|أ|إ|ى|ع|ح|ه|ة)/, 'A'],
  [/^(ie|ee|ea|e|i|y|ي|ئ)/, 'E'],
  [/^o/, 'O'],
  [/^(ph|pf|f|v|ف)/, 'F'],
  [/^(m|b|p|م|ب)+/, 'M'],
  [/^(l|ل)+/, 'L'],
  [/^[\p{L}\p{N}]/u, 'S'],
];
// i18n-ignore-end

/** more than this he does not say: a long list is read by you, not by him */
const MOST_SOUNDS = 90;
const SOUNDS_PER_SECOND = 13;

/** the sounds of a text: words run into each other, only punctuation closes the mouth; he starts and ends at rest */
export const soundsOf = (text: string, most = MOST_SOUNDS): Sound[] => {
  const sounds: Sound[] = ['rest'];
  // ä, ö and ü sound like a, o and u to the lips
  let rest = text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  while (rest && sounds.length < most) {
    const [match, sound] = SOUNDS.map(([pattern, name]) => [pattern.exec(rest)?.[0], name] as const).find(([found]) => found) ?? [];
    if (sound && sound !== sounds[sounds.length - 1]) {
      sounds.push(sound);
    }
    rest = rest.slice(match?.length ?? 1);
  }
  return sounds[sounds.length - 1] === 'rest' ? sounds : [...sounds, 'rest'];
};

/** how long he needs for these sounds */
export const secondsOf = (sounds: Sound[]) => (sounds.length - 1) / SOUNDS_PER_SECOND;

/** the mouth `seconds` after he began: each sound is met exactly, in between one flows into the next */
export const mouthAt = (sounds: Sound[], seconds: number): MouthShape => {
  const at = Math.max(0, seconds * SOUNDS_PER_SECOND);
  const index = Math.floor(at);
  if (index >= sounds.length - 1) {
    return {};
  }
  const [from, to]: MouthShape[] = [SHAPES[sounds[index]], SHAPES[sounds[index + 1]]];
  const share = (1 - Math.cos((at - index) * Math.PI)) / 2;
  const names = new Set([...Object.keys(from), ...Object.keys(to)]) as Set<keyof MouthShape>;
  return Object.fromEntries([...names].map((name) => [name, (from[name] ?? 0) * (1 - share) + (to[name] ?? 0) * share]));
};

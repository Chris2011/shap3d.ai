// The detail sliders – MakeHuman's modifiers of face, torso, arms and legs, breast, measures, body shapes and
// asymmetry – how much of their targets they call for, their mirror on the other side, and MakeHuman's .mhm files.
// Pure: the tests run it in node (hence the .ts in its import).
import { DEFAULT_VALUES, ageWeights, combine, threeWay, valuesOf, type HumanValues, type Weights } from './macro.ts';

/** slider values by modifier name ("head/head-age-decr|incr", "bodyshapes/bodyshapes-elvs-fem-apple" …) */
export type Modifiers = Record<string, number>;

/** the breast's two sliders that work like macros – both 0.5 by default */
export const BREAST_SIZE = 'breast/BreastSize';
export const BREAST_FIRMNESS = 'breast/BreastFirmness';

/** "folder/name-min|max": a slider from −1 (min) to 1 (max) */
const PAIR = /^(.*)-([a-z]+)\|([a-z]+)$/;
export const isPair = (mod: string) => PAIR.test(mod);
export const rangeOf = (mod: string): [number, number] => (isPair(mod) ? [-1, 1] : [0, 1]);
export const defaultOf = (mod: string) => (mod === BREAST_SIZE || mod === BREAST_FIRMNESS ? 0.5 : 0);

/** the known modifiers of `given` within their range – the ones at their default left out */
export const keepModifiers = (given: Record<string, unknown> | undefined, known: ReadonlySet<string>): Modifiers => {
  const kept: Modifiers = {};
  for (const [mod, raw] of Object.entries(given ?? {})) {
    const value = Number(raw);
    if (!known.has(mod) || !Number.isFinite(value)) {
      continue;
    }
    const [low, high] = rangeOf(mod);
    const inRange = Math.min(high, Math.max(low, value));
    if (Math.abs(inRange - defaultOf(mod)) > 1e-6) {
      kept[mod] = inRange;
    }
  }
  return kept;
};

/** the same modifier on the other side ("armslegs/r-hand-scale-decr|incr" ↔ "armslegs/l-hand-…"), else null */
export const mirrorOf = (mod: string) => {
  const match = mod.match(/^([^/]+)\/([lr])-(.*)$/);
  return match ? `${match[1]}/${match[2] === 'l' ? 'r' : 'l'}-${match[3]}` : null;
};

/** the breast's own targets: female only, from child on, by cup and firmness on top of the body's macros */
const breastWeights = (modifiers: Modifiers, values: HumanValues): Weights => {
  const female = 1 - values.gender;
  if (female <= 0) {
    return {};
  }
  // there are no baby breasts – that share has none
  const { baby: _baby, ...age } = ageWeights(values.age);
  const all = combine(
    { female },
    age,
    threeWay(values.muscle, 'minmuscle', 'averagemuscle', 'maxmuscle'),
    threeWay(values.weight, 'minweight', 'averageweight', 'maxweight'),
    threeWay(modifiers[BREAST_SIZE] ?? 0.5, 'mincup', 'averagecup', 'maxcup'),
    threeWay(modifiers[BREAST_FIRMNESS] ?? 0.5, 'minfirmness', 'averagefirmness', 'maxfirmness'),
  );
  // the average cup at average firmness is the body itself – it has no target
  return Object.fromEntries(
    Object.entries(all)
      .filter(([name, share]) => share > 1e-6 && !name.endsWith('averagecup-averagefirmness'))
      .map(([name, share]) => [`breast/${name}`, share]),
  );
};

/** how much of each detail target (named "folder/file") the sliders call for */
export const detailWeights = (modifiers: Modifiers, values: HumanValues): Weights => {
  const weights: Weights = breastWeights(modifiers, values);
  for (const [mod, value] of Object.entries(modifiers)) {
    if (mod === BREAST_SIZE || mod === BREAST_FIRMNESS || !value) {
      continue;
    }
    const pair = mod.match(PAIR);
    if (!pair) {
      weights[mod] = value;
    } else {
      weights[`${pair[1]}-${value < 0 ? pair[2] : pair[3]}`] = Math.abs(value);
    }
  }
  return weights;
};

// ---------------------------------------------------------------- .mhm
/** MakeHuman's names of the macro sliders */
const MACROS: [string, keyof HumanValues][] = [
  ['macrodetails/Gender', 'gender'],
  ['macrodetails/Age', 'age'],
  ['macrodetails/African', 'african'],
  ['macrodetails/Asian', 'asian'],
  ['macrodetails/Caucasian', 'caucasian'],
  ['macrodetails-universal/Muscle', 'muscle'],
  ['macrodetails-universal/Weight', 'weight'],
  ['macrodetails-height/Height', 'height'],
  ['macrodetails-proportions/BodyProportions', 'proportions'],
];

/** a human as an .mhm file MakeHuman and MPFB open – its name, macros and the detail sliders that are not 0 */
export const toMhm = (name: string, values: HumanValues, modifiers: Modifiers) =>
  [
    '# Written by Shap3D.ai', // i18n-ignore – file content
    'version v1.1.1',
    `name ${name.replace(/\s+/g, ' ').trim() || 'human'}`,
    ...MACROS.map(([mhm, key]) => `modifier ${mhm} ${values[key].toFixed(6)}`),
    // the library's targets are no modifiers MakeHuman knows
    ...Object.entries(modifiers)
      .filter(([mod]) => !mod.startsWith('library/'))
      .map(([mod, value]) => `modifier ${mod} ${value.toFixed(6)}`),
    'subdivide False',
    '',
  ].join('\n');

/** what an .mhm file says about the body – its name, macros and modifiers; clothes, skin, eyes … wait for later steps */
export const fromMhm = (text: string) => {
  let name = '';
  const given: Partial<Record<keyof HumanValues, number>> = {};
  const modifiers: Record<string, number> = {};
  for (const line of text.split(/\r?\n/)) {
    const [word, ...rest] = line.trim().split(/\s+/);
    if (word === 'name') {
      name = rest.join(' ');
    } else if (word === 'modifier' && rest.length >= 2) {
      const [mod, value] = [rest[0], Number(rest[1])];
      const macro = MACROS.find(([mhm]) => mhm === mod);
      if (macro) {
        given[macro[1]] = value;
      } else if (Number.isFinite(value)) {
        modifiers[mod] = value;
      }
    }
  }
  return { name, values: valuesOf({ ...DEFAULT_VALUES, ...given }), modifiers };
};

// The macro sliders of MakeHuman – gender, age, muscle, weight, height, proportions and the three origins – and how
// much of each macro target they call for. Rebuilt from MakeHuman's documented target names and its macro modifier
// (no MakeHuman code). Pure numbers: the tests run them in node.

export interface HumanValues {
  /** 0 female … 1 male */
  gender: number;
  /** 0 = 1 year, 0.1875 = 11, 0.5 = 25, 1 = 90 */
  age: number;
  /** 0 … 1, 0.5 average */
  muscle: number;
  weight: number;
  height: number;
  proportions: number;
  /** shares of the origins – they are taken in proportion to each other */
  african: number;
  asian: number;
  caucasian: number;
}

export const DEFAULT_VALUES: HumanValues = {
  gender: 0.5,
  age: 0.5,
  muscle: 0.5,
  weight: 0.5,
  height: 0.5,
  proportions: 0.5,
  african: 1 / 3,
  asian: 1 / 3,
  caucasian: 1 / 3,
};

const clamp = (value: unknown, fallback: number) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : fallback;
};

/** the values within their bounds, missing and wrong ones the defaults, the origins adding up to one */
export const valuesOf = (given: Partial<Record<keyof HumanValues, unknown>> = {}): HumanValues => {
  const values = Object.fromEntries(
    (Object.keys(DEFAULT_VALUES) as (keyof HumanValues)[]).map((key) => [key, clamp(given[key], DEFAULT_VALUES[key])]),
  ) as unknown as HumanValues;
  const origins = values.african + values.asian + values.caucasian;
  for (const key of ['african', 'asian', 'caucasian'] as const) {
    values[key] = origins > 0 ? values[key] / origins : 1 / 3;
  }
  return values;
};

/** years of an age value, and back – MakeHuman's four fixed points with straight lines between */
const AGES: [number, number][] = [
  [0, 1],
  [0.1875, 11],
  [0.5, 25],
  [1, 90],
];
export const yearsOf = (age: number) => {
  for (let k = 1; k < AGES.length; k++) {
    const [[a, ya], [b, yb]] = [AGES[k - 1], AGES[k]];
    if (age <= b) {
      return ya + ((Math.max(age, a) - a) / (b - a)) * (yb - ya);
    }
  }
  return 90;
};
export const ageOf = (years: number) => {
  for (let k = 1; k < AGES.length; k++) {
    const [[a, ya], [b, yb]] = [AGES[k - 1], AGES[k]];
    if (years <= yb) {
      return a + ((Math.max(years, ya) - ya) / (yb - ya)) * (b - a);
    }
  }
  return 1;
};

export type Weights = Record<string, number>;
/** a value between three points: min below 0.5, average at it, max above */
export const threeWay = (value: number, low: string, mid: string, high: string): Weights =>
  value < 0.5 ? { [low]: 1 - value / 0.5, [mid]: value / 0.5 } : { [mid]: 1 - (value - 0.5) / 0.5, [high]: (value - 0.5) / 0.5 };
/** a value that moves away from the base on either side: low below 0.5, high above, nothing at 0.5 */
const twoWay = (value: number, low: string, high: string): Weights =>
  value < 0.5 ? { [low]: (0.5 - value) / 0.5 } : value > 0.5 ? { [high]: (value - 0.5) / 0.5 } : {};

export const ageWeights = (age: number): Weights =>
  age < 0.1875
    ? { baby: 1 - age / 0.1875, child: age / 0.1875 }
    : age < 0.5
      ? { child: 1 - (age - 0.1875) / 0.3125, young: (age - 0.1875) / 0.3125 }
      : { young: 1 - (age - 0.5) / 0.5, old: (age - 0.5) / 0.5 };

/** every combination of the weights' keys, joined by "-", with the product of their weights */
export const combine = (...parts: Weights[]): Weights =>
  parts.reduce<Weights>(
    (sum, part) =>
      Object.fromEntries(
        Object.entries(sum).flatMap(([key, weight]) =>
          Object.entries(part).map(([name, share]) => [key ? `${key}-${name}` : name, weight * share]),
        ),
      ),
    { '': 1 },
  );

/** how much of each macro target (by its file name without .target) the values call for – only those above zero */
export const targetWeights = (given: HumanValues): Weights => {
  const values = valuesOf(given as unknown as Record<string, unknown>);
  const gender = { female: 1 - values.gender, male: values.gender };
  const age = ageWeights(values.age);
  const muscle = threeWay(values.muscle, 'minmuscle', 'averagemuscle', 'maxmuscle');
  const weight = threeWay(values.weight, 'minweight', 'averageweight', 'maxweight');
  const body = combine(gender, age, muscle, weight);
  const all: Weights = {
    ...Object.fromEntries(Object.entries(body).map(([key, share]) => [`universal-${key}`, share])),
    ...combine({ african: values.african, asian: values.asian, caucasian: values.caucasian }, gender, age),
    ...combine(body, twoWay(values.height, 'minheight', 'maxheight')),
    ...combine(body, twoWay(values.proportions, 'uncommonproportions', 'idealproportions')),
  };
  return Object.fromEntries(Object.entries(all).filter(([, share]) => share > 1e-6));
};

/** a random grown-up: any gender and origin, age 18–70, the rest around the middle */
export const randomValues = (random: () => number = Math.random): HumanValues => {
  const near = (spread: number) => 0.5 + (random() - 0.5) * spread;
  const origins = [random(), random(), random()].map((share) => share ** 3);
  return valuesOf({
    gender: random(),
    age: ageOf(18 + random() * 52),
    muscle: near(0.8),
    weight: near(0.8),
    height: near(0.9),
    proportions: near(0.8),
    african: origins[0],
    asian: origins[1],
    caucasian: origins[2],
  });
};

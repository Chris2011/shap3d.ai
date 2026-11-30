// Parameters of a parametric component: what each one is, keeping a typed value within its bounds, and the script
// that builds the component again – plain values only, tested in test/params.test.ts.

export type ParamType = 'length' | 'count' | 'material';

export interface ParamSpec {
  name: string;
  /** shown in the panel – text or a message key */
  label: string;
  type: ParamType;
  /** metres (length), a whole number (count) or a material's name ('' for none) */
  default: number | string;
  min?: number;
  max?: number;
}

export type ParamValues = Record<string, number | string>;

/** what a parametric component keeps on its definition */
export interface ParametricData {
  /** the source of the build function, `(p) => { … }` */
  code: string;
  spec: ParamSpec[];
  values: ParamValues;
}

/** a value for a parameter: numbers within its bounds (counts whole), anything else its default */
export const keepValue = (spec: ParamSpec, value: unknown): number | string => {
  if (spec.type === 'material') {
    return typeof value === 'string' ? value : String(spec.default);
  }
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) {
    return spec.default;
  }
  const within = Math.min(spec.max ?? Infinity, Math.max(spec.min ?? -Infinity, number));
  return spec.type === 'count' ? Math.round(within) : within;
};

/** every parameter's value: given ones kept within bounds, missing ones their defaults */
export const valuesOf = (spec: ParamSpec[], given: ParamValues = {}): ParamValues =>
  Object.fromEntries(spec.map((param) => [param.name, param.name in given ? keepValue(param, given[param.name]) : param.default]));

/** is this the source of a function – the only code a parametric component runs */
export const isFunctionSource = (code: string) => /^\s*(\(\s*[\w$]*\s*\)|[\w$]+)\s*=>|^\s*function\b/.test(code);

/** the script that builds a component again with new values – run through the app's script runner (one undo step) */
export const rebuildScript = (instanceId: number, values: ParamValues, code: string) =>
  `s3d.parametricRebuild(${JSON.stringify(instanceId)}, ${JSON.stringify(values)}, ${code});`;

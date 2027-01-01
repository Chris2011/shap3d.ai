import type { IfcData, IfcPropertySets, IfcValue } from './ifcData';

/** The kinds of property the panel can add, with their type in the file. */
export const PROPERTY_TYPES = {
  text: 'IFCLABEL',
  number: 'IFCREAL',
  yesNo: 'IFCBOOLEAN',
  length: 'IFCLENGTHMEASURE',
  area: 'IFCAREAMEASURE',
  volume: 'IFCVOLUMEMEASURE',
} as const;
export type PropertyKind = keyof typeof PROPERTY_TYPES;

/** the unit a number of this type is in – '' where it has none */
export const unitOf = (type: string) => (/AREA/.test(type) ? 'm²' : /VOLUME/.test(type) ? 'm³' : /LENGTH/.test(type) ? 'm' : '');

/** The set the buildingSMART standard gives a class, e.g. Pset_WallCommon. */
export const commonSet = (ifcClass: string) => `Pset_${ifcClass.replace(/^Ifc/, '').replace(/(StandardCase|ElementedCase)$/, '')}Common`;

/** typed text as a number, with a comma or a point; null when it is none */
export const typedNumber = (text: string) => {
  const number = Number(text.trim().replace(',', '.'));
  return text.trim() && Number.isFinite(number) ? number : null;
};

/** `data` with a property set to `value`, or without it (undefined); a set without properties goes too */
export const withProperty = (data: IfcData, setName: string, name: string, value: IfcValue | undefined): IfcData => {
  const { [name]: previous, ...others } = data.properties?.[setName] ?? {};
  // a changed property keeps its place in the list
  const values = value && previous ? { ...data.properties![setName], [name]: value } : value ? { ...others, [name]: value } : others;
  const { [setName]: _, ...otherSets } = data.properties ?? {};
  const sets: IfcPropertySets = Object.keys(values).length ? { ...data.properties, [setName]: values } : otherSets;
  const { properties: __, ...rest } = data;
  return Object.keys(sets).length ? { ...rest, properties: sets } : rest;
};

/** what a script gives for a property: a plain value, or one with its type */
export type ScriptValue = string | number | boolean | { value: string | number | boolean; type?: string };

const PLAIN_TYPES: Record<string, string> = { number: PROPERTY_TYPES.number, boolean: PROPERTY_TYPES.yesNo };

export const scriptValue = (given: ScriptValue): IfcValue => {
  const { value, type } = typeof given === 'object' ? given : { value: given, type: undefined };
  return { value, type: type?.toUpperCase() ?? PLAIN_TYPES[typeof value] ?? PROPERTY_TYPES.text };
};

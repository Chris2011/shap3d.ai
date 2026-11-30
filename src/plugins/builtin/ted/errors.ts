/** the app's messages Ted can explain – `toast.<id>` is the message, `ted.error.<id>` what happened and what helps */
export const ERROR_IDS = [
  'notASolid',
  'selectTwoSolids',
  'holesNeedSolids',
  'solidFailed',
  'edgesNotInProcedure',
  'selectEdgesInGroup',
  'noOuterEdges',
  'roundCornerTooShort',
  'invalidLength',
  'locked',
  'saveFailed',
  'noValidPath',
] as const;

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** a message's text as a pattern: its `{placeholders}` match anything */
const patternOf = (template: string) =>
  new RegExp(
    `^${template
      .split(/\{\w+\}/)
      .map(escapeRegExp)
      .join('[\\s\\S]*')}$`,
  );

/** which of the messages (id → text in the language shown) a toast is – or null */
export const matchError = (toast: string, templates: Record<string, string>) => {
  const text = toast.trim();
  return Object.keys(templates).find((id) => patternOf(templates[id].trim()).test(text)) ?? null;
};

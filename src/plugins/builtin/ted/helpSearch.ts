// Ted's help search: the questions he knows and the tools, found by the words of a question – plain text only,
// checked in scripts/checks/tedHelp.check.mts.

export interface HelpEntry {
  id: string;
  title: string;
  text: string;
  /** a tool entry: the tool's id, so Ted can switch to it */
  tool?: string;
}

/** words of a text: lower case, accents and umlauts folded, at least three letters */
export const wordsOf = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 3);

/** how well two words match: the same (2), one the start of the other (1), else 0 */
const matchOf = (asked: string, known: string) => (asked === known ? 2 : known.startsWith(asked) || asked.startsWith(known) ? 1 : 0);

/**
 * The entries that fit a question best, best first: every word of the question counts where it is found – three times
 * in a title, once in the text. Entries without any match are left out.
 */
export const searchHelp = (question: string, entries: HelpEntry[], limit = 4) => {
  const asked = wordsOf(question);
  if (!asked.length) {
    return [];
  }
  return entries
    .map((entry) => {
      const [title, text] = [wordsOf(entry.title), wordsOf(entry.text)];
      const score = asked.reduce(
        (sum, word) =>
          sum + 3 * Math.max(0, ...title.map((known) => matchOf(word, known))) + Math.max(0, ...text.map((known) => matchOf(word, known))),
        0,
      );
      return { entry, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ entry }) => entry);
};

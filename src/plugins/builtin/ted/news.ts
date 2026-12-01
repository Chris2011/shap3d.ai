/** one thing that is new: its headline and a sentence about it */
export interface NewsItem {
  title: string;
  text: string;
}
/** what a version brought: the new and changed things, and how many fixes */
export interface VersionNews {
  version: string;
  items: NewsItem[];
  fixes: number;
}

/** Markdown left as plain text: emphasis, code and links become their words */
const plain = (markdown: string) =>
  markdown
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|__|`/g, '')
    .replace(/(^|[\s(])_([^_]+)_/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();

/** a sentence of at most `limit` characters – the first one, cut at a word with "…" when it is longer */
const firstSentence = (text: string, limit = 110) => {
  const sentence = /^.*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text;
  return sentence.length <= limit ? sentence : `${sentence.slice(0, limit).replace(/\s+\S*$/, '')} …`;
};

/** compares "0.14.0" and "0.9.2" as versions – < 0 when `a` is older */
export const compareVersions = (a: string, b: string) => {
  const left = a.split('.').map(Number),
    right = b.split('.').map(Number);
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference) {
      return difference;
    }
  }
  return 0;
};

/**
 * The versions after `since` up to `upTo` (newest first) as the CHANGELOG describes them: each entry under "Added"
 * and "Changed" with its bold headline and first sentence, and the entries under "Fixed" counted.
 */
export const newsSince = (changelog: string, since: string, upTo: string): VersionNews[] => {
  const result: VersionNews[] = [];
  for (const section of changelog.split(/^## /m).slice(1)) {
    const version = /^\[([\d.]+)\]/.exec(section)?.[1];
    if (!version || compareVersions(version, since) <= 0 || compareVersions(version, upTo) > 0) {
      continue;
    }
    const news: VersionNews = { version, items: [], fixes: 0 };
    let kind = '';
    for (const line of section.split(/\r?\n/)) {
      const heading = /^### (\w+)/.exec(line);
      if (heading) {
        kind = heading[1];
        continue;
      }
      if (!line.startsWith('- ')) {
        continue;
      }
      if (kind === 'Fixed') {
        news.fixes++;
      } else if (kind === 'Added' || kind === 'Changed') {
        const bold = /^- \*\*(.+?)\*\*(.*)$/.exec(line);
        const title = bold ? plain(bold[1]) : firstSentence(plain(line.slice(2)), 60);
        // the words after the headline – the part after its colon when there is one
        const rest = bold ? plain(bold[2]).replace(/^[^:]*:\s*/, (match) => (match.length < 80 ? '' : match)) : '';
        news.items.push({ title, text: rest ? firstSentence(rest.charAt(0).toUpperCase() + rest.slice(1)) : '' });
      }
    }
    result.push(news);
  }
  return result.sort((a, b) => compareVersions(b.version, a.version));
};

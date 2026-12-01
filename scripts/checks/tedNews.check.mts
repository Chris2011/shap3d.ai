// Self-check of what Ted reads from the CHANGELOG after an update – run with: node scripts/checks/tedNews.check.mts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareVersions, newsSince } from '../../src/plugins/builtin/ted/news.ts';

assert.ok(compareVersions('0.9.0', '0.14.0') < 0);
assert.ok(compareVersions('0.14.0', '0.14.0') === 0);
assert.ok(compareVersions('1.0', '0.99.9') > 0);

const sample = `# Changelog

## [0.3.0] – Unreleased

### Added

- **Tabs** (_File › New tab_): several models open at once. Each keeps its own undo steps.
- A plain entry without a headline that is rather long and keeps going on for a while.

### Fixed

- **One** fix.
- Another fix.

## [0.2.0] – 2026-01-02

### Changed

- **Faster [import](docs/import.md)** of \`.obj\` files.

## [0.1.0] – 2026-01-01

### Added

- **Everything**.
`;

const news = newsSince(sample, '0.1.0', '0.3.0');
assert.deepEqual(
  news.map((version) => version.version),
  ['0.3.0', '0.2.0'],
  'newest first, the version seen left out',
);
assert.deepEqual(news[0].items[0], { title: 'Tabs', text: 'Several models open at once.' });
assert.equal(news[0].items[1].title, 'A plain entry without a headline that is rather long and …');
assert.equal(news[0].fixes, 2);
assert.deepEqual(news[1].items[0], { title: 'Faster import', text: 'Of .obj files.' });
assert.deepEqual(newsSince(sample, '0.3.0', '0.3.0'), [], 'nothing new');
assert.deepEqual(
  newsSince(sample, '0.1.0', '0.2.0').map((version) => version.version),
  ['0.2.0'],
  'nothing after the version running',
);

// the real CHANGELOG reads without surprises
const real = newsSince(readFileSync('CHANGELOG.md', 'utf8'), '0.12.0', '0.14.0');
assert.deepEqual(
  real.map((version) => version.version),
  ['0.14.0', '0.13.0'],
);
for (const { items } of real) {
  assert.ok(items.length > 0);
  for (const item of items) {
    assert.ok(item.title && !/[*`]/.test(item.title + item.text), JSON.stringify(item));
  }
}

console.log('ted news ok');

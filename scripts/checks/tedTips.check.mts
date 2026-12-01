// Self-check of the tips Ted gives for the way a model is built – run with: node scripts/checks/tedTips.check.mts
import assert from 'node:assert/strict';
import { tipFor, type TedEvent } from '../../src/plugins/builtin/ted/tips.ts';

const step = (name: string): TedEvent => ({ kind: 'step', name });
const undo = (name: string): TedEvent => ({ kind: 'undo', name });
const tool = (name: string): TedEvent => ({ kind: 'tool', name });
const times = (count: number, events: TedEvent[]) => Array.from({ length: count }, () => events).flat();

// nothing done: no tip
assert.equal(tipFor([], []), null);

// moved and undone three times
const movedBack = times(3, [step('tools.move'), undo('tools.move')]);
assert.equal(tipFor(movedBack, []), 'moveUndone');
assert.equal(tipFor(movedBack.slice(0, 4), []), null, 'twice is not yet a habit');
assert.equal(tipFor(movedBack, ['moveUndone']), null, 'given once, never again');

// two rectangles of four lines each
const twoBoxes = [...times(4, [step('tools.line')]), tool('select'), tool('line'), ...times(4, [step('tools.line')])];
assert.equal(tipFor(twoBoxes, []), 'linesToRectangle');
assert.equal(tipFor([tool('rectangle'), ...twoBoxes], []), null, 'knows the rectangle tool already');
assert.equal(tipFor(times(3, [step('tools.line')]), []), null, 'a few lines are just lines');

// three copies in a row
assert.equal(tipFor(times(3, [step('commands.copy')]), []), 'copyOneByOne');
assert.equal(tipFor([step('commands.copy'), step('tools.move'), step('commands.copy'), step('commands.copy')], []), null);

// orbit taken three times
assert.equal(tipFor([tool('orbit'), tool('select'), tool('orbit'), tool('line'), tool('orbit')], []), 'orbitTool');

// only the last events count
assert.equal(tipFor([...movedBack, ...times(40, [step('tools.line'), tool('select')])], []), null, 'long ago');

console.log('ted tips ok');

// Self-check of Ted's help search – run with: node scripts/checks/tedHelp.check.mts
import assert from 'node:assert/strict';
import { matchError } from '../../src/plugins/builtin/ted/errors.ts';
import { searchHelp, wordsOf } from '../../src/plugins/builtin/ted/helpSearch.ts';

assert.deepEqual(wordsOf('Wie füge ich Flächen zusammen?'), ['wie', 'fuge', 'ich', 'flachen', 'zusammen']);

const entries = [
  { id: 'scale', title: 'Ein Modell auf echte Größe bringen', text: 'Mit dem Maßband eine bekannte Strecke messen und ihre Länge tippen.' },
  { id: 'move', title: 'Etwas genau verschieben', text: 'Verschieben wählen, klicken, Länge tippen und Enter.', tool: 'move' },
  { id: 'face', title: 'Warum entsteht keine Fläche?', text: 'Die Kanten liegen nicht in einer Ebene oder der Umriss ist offen.' },
];
// the title counts more than the text, umlauts do not matter
assert.equal(searchHelp('Grösse des Modells', entries)[0].id, 'scale');
assert.equal(searchHelp('flache fehlt', entries)[0].id, 'face');
// a word starting another counts too: "verschieb" finds "verschieben"
assert.equal(searchHelp('verschieb', entries)[0].id, 'move');
// nothing fits, nothing asked
assert.deepEqual(searchHelp('Raumschiff', entries), []);
assert.deepEqual(searchHelp('?', entries), []);
assert.equal(searchHelp('länge', entries, 1).length, 1);
// a toast is matched to its message, placeholders match anything
const messages = { notASolid: '„{name}“ ist kein geschlossener Körper.', invalidLength: 'Ungültige Länge: {value}', locked: 'Gesperrt' };
assert.equal(matchError('„Tisch (2)“ ist kein geschlossener Körper.', messages), 'notASolid');
assert.equal(matchError('Ungültige Länge: 12x', messages), 'invalidLength');
assert.equal(matchError(' Gesperrt ', messages), 'locked');
assert.equal(matchError('Gesperrt und mehr', messages), null);
assert.equal(matchError('Kopiert', messages), null);
console.log('tedHelp ok');

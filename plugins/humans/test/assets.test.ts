import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assetsFromFiles, entriesOf, isAssetFile, searchEntries } from '../src/assets.ts';

// two entries as MakeHuman's assets.json has them, a Blender node setup and a broken one
const INDEX = {
  '3': {
    username: 'Joel Palmius',
    category: 'Head detail',
    license: 'CC0',
    title: 'Elf ears',
    nid: 3,
    type: 'target',
    files: {
      render: 'http://files.makehumancommunity.org/sites/default/files/targets/1/elfears.png',
      file: 'http://files.makehumancommunity.org/sites/default/files/targets/1/elf-ears.target',
    },
    description: 'The target makes the ears long and pointy.',
  },
  '10': {
    username: 'Mindfront',
    category: 'Hair',
    license: 'CC-BY',
    title: 'Short ponytail',
    nid: 10,
    type: 'clothes',
    files: {
      mhclo: 'http://files.makehumancommunity.org/sites/default/files/clothes/9/ponytail.mhclo',
      obj: 'http://files.makehumancommunity.org/sites/default/files/clothes/9/ponytail.obj',
      thumb: 'http://files.makehumancommunity.org/sites/default/files/clothes/9/ponytail.thumb',
    },
  },
  '11': { type: 'node_setups_and_blender_specific', nid: 11, files: {} },
  '12': null,
};

test('the community index: entries with https links, kinds told apart, Blender setups left out', () => {
  const entries = entriesOf(INDEX);
  assert.equal(entries.length, 2);
  const [ears, hair] = entries;
  assert.equal(ears.id, 'community-3');
  assert.equal(ears.kind, 'target');
  assert.equal(ears.license, 'CC0');
  assert.equal(ears.picture, 'https://files.makehumancommunity.org/sites/default/files/targets/1/elfears.png');
  assert.equal(ears.files['elf-ears.target'], 'https://files.makehumancommunity.org/sites/default/files/targets/1/elf-ears.target');
  assert.equal(hair.kind, 'hair');
  assert.equal(hair.author, 'Mindfront');
  assert.equal(hair.picture, 'https://files.makehumancommunity.org/sites/default/files/clothes/9/ponytail.thumb');
  assert.deepEqual(entriesOf(null), []);
});

test('search: every word, any of title, category, author and description, the kind if given', () => {
  const entries = entriesOf(INDEX);
  assert.deepEqual(
    searchEntries(entries, 'pointy EARS').map((entry) => entry.id),
    ['community-3'],
  );
  assert.deepEqual(
    searchEntries(entries, 'mindfront').map((entry) => entry.id),
    ['community-10'],
  );
  assert.deepEqual(searchEntries(entries, '', 'hair').length, 1);
  assert.deepEqual(searchEntries(entries, 'ears', 'hair'), []);
  assert.equal(searchEntries(entries, '').length, 2);
});

test('local files: an asset per main file with its mesh, material and pictures, licence and author from its lines', () => {
  const files = [
    {
      path: 'data/hair/bob/bob.mhclo',
      text: '# license CC-BY 4.0\nauthor Jane Doe\nname Bob cut\nobj_file bob.obj\nmaterial bob.mhmat\n',
    },
    { path: 'data/hair/bob/bob.obj' },
    { path: 'data/hair/bob/bob.thumb' },
    { path: 'data/hair/bob/bob.mhmat', text: 'name Bob\ndiffuseTexture bob_diffuse.png\nlicense CC0\n' },
    { path: 'data/hair/bob/bob_diffuse.png' },
    { path: 'data/skins/young/young.mhmat', text: 'name Young\nlicense CC0\n' },
    { path: 'data/targets/custom/long-neck.target', text: '# author Me\n12 0.1 0 0\n' },
    { path: 'readme.txt' },
  ];
  const entries = assetsFromFiles(files);
  const byId = Object.fromEntries(entries.map((entry) => [entry.id, entry]));
  const hair = byId['local-data/hair/bob/bob.mhclo'];
  assert.equal(hair.kind, 'hair');
  assert.equal(hair.title, 'Bob cut');
  assert.equal(hair.author, 'Jane Doe');
  assert.equal(hair.license, 'CC-BY');
  assert.deepEqual(Object.keys(hair.files).sort(), ['bob.mhclo', 'bob.mhmat', 'bob.obj', 'bob.thumb']);
  assert.equal(hair.picture, 'data/hair/bob/bob.thumb');
  const hairMaterial = byId['local-data/hair/bob/bob.mhmat'];
  assert.equal(hairMaterial.kind, 'hair');
  assert.ok(hairMaterial.files['bob_diffuse.png']);
  assert.equal(hairMaterial.files['bob.obj'], undefined);
  assert.equal(byId['local-data/skins/young/young.mhmat'].kind, 'skin');
  assert.equal(byId['local-data/targets/custom/long-neck.target'].author, 'Me');
  assert.equal(entries.length, 4);
  assert.ok(isAssetFile('x/y.mhclo') && isAssetFile('a.PNG') && !isAssetFile('readme.txt'));
});

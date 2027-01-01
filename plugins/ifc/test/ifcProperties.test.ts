import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commonSet, scriptValue, typedNumber, withProperty } from '../src/ifcProperties.ts';

test('a property is added, changed in its place and taken away, the data given stay as they were', () => {
  const text = (value: string) => ({ value, type: 'IFCLABEL' });
  const bare = { class: 'IfcWall' };
  const one = withProperty(bare, 'A', 'x', text('1'));
  const two = withProperty(one, 'A', 'y', text('2'));
  const changed = withProperty(two, 'A', 'x', text('3'));
  assert.deepEqual(Object.entries(changed.properties!.A), [
    ['x', text('3')],
    ['y', text('2')],
  ]);
  assert.deepEqual(one, { class: 'IfcWall', properties: { A: { x: text('1') } } });
  assert.deepEqual(withProperty(withProperty(changed, 'B', 'z', text('4')), 'B', 'z', undefined), changed);
  assert.deepEqual(withProperty(one, 'A', 'x', undefined), bare, 'no empty sets are left');
  assert.deepEqual(withProperty(bare, 'A', 'x', undefined), bare);
});

test('numbers, set names and the values of scripts', () => {
  assert.deepEqual(['0,24', ' 3.5 ', '-1e3', '', 'F90', 'Infinity'].map(typedNumber), [0.24, 3.5, -1000, null, null, null]);
  assert.equal(commonSet('IfcWallStandardCase'), 'Pset_WallCommon');
  assert.deepEqual(
    ['F90', 2, false].map(scriptValue).map(({ type }) => type),
    ['IFCLABEL', 'IFCREAL', 'IFCBOOLEAN'],
  );
  assert.deepEqual(scriptValue({ value: 0.24, type: 'IfcLengthMeasure' }), { value: 0.24, type: 'IFCLENGTHMEASURE' });
});

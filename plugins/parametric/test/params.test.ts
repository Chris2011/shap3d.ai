import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isFunctionSource, keepValue, rebuildScript, valuesOf, type ParamSpec } from '../src/params.ts';

const SPEC: ParamSpec[] = [
  { name: 'width', label: 'Width', type: 'length', default: 0.8, min: 0.2, max: 3 },
  { name: 'boards', label: 'Boards', type: 'count', default: 4, min: 2, max: 12 },
  { name: 'material', label: 'Material', type: 'material', default: '' },
];

test('values stay within their bounds, counts are whole, nonsense falls back to the default', () => {
  assert.equal(keepValue(SPEC[0], 5), 3);
  assert.equal(keepValue(SPEC[0], 0.05), 0.2);
  assert.equal(keepValue(SPEC[1], 4.6), 5);
  assert.equal(keepValue(SPEC[1], '7'), 7);
  assert.equal(keepValue(SPEC[1], 'many'), 4);
  assert.equal(keepValue(SPEC[2], 'Oak'), 'Oak');
});

test('missing values take their defaults, given ones are kept within bounds, unknown ones go', () => {
  assert.deepEqual(valuesOf(SPEC, { boards: 30, colour: 'red' }), { width: 0.8, boards: 12, material: '' });
});

test('only function sources are taken as build code', () => {
  assert.ok(isFunctionSource('(p) => { s3d.box([0, 0, 0], p.width, 1, 1); }'));
  assert.ok(isFunctionSource('p => s3d.box([0, 0, 0], 1, 1, 1)'));
  assert.ok(isFunctionSource('function (p) { }'));
  assert.ok(!isFunctionSource('s3d.clear(); (p) => {}'));
});

test('the rebuild script passes the instance, the values as JSON and the function', () => {
  assert.equal(rebuildScript(7, { width: 1 }, '(p) => {}'), 's3d.parametricRebuild(7, {"width":1}, (p) => {});');
});

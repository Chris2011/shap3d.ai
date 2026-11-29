// Self-check of the SVG import's unit – run with: node scripts/checks/svgUnits.check.mts
import assert from 'node:assert/strict';
import { PIXEL, svgUnitMetres } from '../../src/plugins/builtin/imports/svgUnits.ts';

const close = (a: number, b: number) => Math.abs(a - b) < 1e-12;

// a drawing in mm (Inkscape, laser templates): one user unit is a millimetre
assert.ok(close(svgUnitMetres('<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297">'), 0.001));
// scaled: 100 mm wide, viewBox 1000 wide – a user unit is 0.1 mm
assert.ok(close(svgUnitMetres("<svg width='100mm' viewBox='0,0,1000,500'>"), 0.0001));
// inches
assert.ok(close(svgUnitMetres('<svg width="2in" viewBox="0 0 2 1">'), 0.0254));
// plain pixels, or no size at all: a CSS pixel
assert.ok(close(svgUnitMetres('<svg width="300" height="100" viewBox="0 0 300 100">'), PIXEL));
assert.ok(close(svgUnitMetres('<svg viewBox="0 0 300 100">'), PIXEL));
assert.ok(close(svgUnitMetres('<?xml version="1.0"?><svg>'), PIXEL));
console.log('svgUnits ok');

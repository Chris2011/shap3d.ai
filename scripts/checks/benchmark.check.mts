// The benchmark's figures: middle and slow frames, and the finest level that still runs fluidly. Run:
// node --experimental-strip-types scripts/checks/benchmark.check.mts
import assert from 'node:assert/strict';
import { bestQuality, sumUp } from '../../src/engine/benchmarkResult.ts';

const times = [10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 50];
assert.deepEqual(sumUp(times), { frame: 10, slow: 50, rate: 100 });
assert.deepEqual(sumUp([20]), { frame: 20, slow: 20, rate: 50 });

const level = (quality: 'standard' | 'high' | 'ultra', frame: number, slow = frame) => ({ quality, frame, slow });
assert.equal(bestQuality([level('standard', 5), level('high', 9), level('ultra', 14)]), 'ultra');
assert.equal(bestQuality([level('standard', 5), level('high', 9), level('ultra', 30)]), 'high');
// quick in the middle, but stumbling
assert.equal(bestQuality([level('standard', 5), level('high', 12, 60), level('ultra', 30)]), 'standard');
assert.equal(bestQuality([level('standard', 40), level('high', 90), level('ultra', 200)]), 'standard');
assert.equal(bestQuality([]), 'standard');
console.log('benchmark: ok');

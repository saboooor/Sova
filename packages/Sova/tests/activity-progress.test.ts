import assert from 'node:assert/strict';
import { test } from 'node:test';
import convertTime from '../src/util/music/convert';
import progressbar from '../src/util/music/progressbar';

test('future starts and elapsed activities stay inside the same progress bar', () => {
  assert.equal(progressbar(100, -50, 5, '-', 'o'), 'o----');
  assert.equal(progressbar(100, 50, 5, '-', 'o'), '--o--');
  assert.equal(progressbar(100, 120, 5, '-', 'o'), '----o');
  assert.equal(progressbar(100, 100, 3, '🔹', '🔘'), '🔹🔹🔘');
});

test('missing or invalid durations never cause a negative repeat or an invalid slider', () => {
  for (const duration of [0, -1, NaN, Infinity]) {
    assert.equal(progressbar(duration, 50, 5, '-', 'o'), '-----');
    assert.equal(convertTime(duration), '0:00');
  }
  assert.equal(progressbar(100, 50, 0, '-', 'o'), '');
});

test('elapsed times retain leading zeroes and hours beyond one day', () => {
  assert.equal(convertTime(5_999), '0:05');
  assert.equal(convertTime(65_000), '1:05');
  assert.equal(convertTime(3_599_999), '59:59');
  assert.equal(convertTime(3_665_000), '1:01:05');
  assert.equal(convertTime(90_005_000), '25:00:05');
});

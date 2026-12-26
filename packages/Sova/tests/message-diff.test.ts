import assert from 'node:assert/strict';
import { test } from 'node:test';
import getDiff from '../src/util/messages/getDiff';

test('large edits return the audit fallback without changing the unlimited API', () => {
  assert.equal(getDiff('x'.repeat(4000), 'y'.repeat(4000), 1023), null);
  assert.equal(getDiff('x'.repeat(1024), 'x', 1023), null);
  assert.equal(getDiff('x'.repeat(1024), 'x'), 'x~~' + 'x'.repeat(1023) + '~~');
  assert.equal(getDiff('a'.repeat(1000), 'b'.repeat(1000), 1023), null);
});

test('the length limit includes Markdown strike-through and bold delimiters', () => {
  assert.equal(getDiff('cat', 'car', 12), 'ca~~t~~**r**');
  assert.equal(getDiff('cat', 'car', 11), null);
  assert.equal(getDiff('a'.repeat(1018), 'a'.repeat(1018) + 'b', 1023)?.length, 1023);
  assert.equal(getDiff('a'.repeat(1019), 'a'.repeat(1019) + 'b', 1023), null);
});

test('bounded and full diffs agree whenever the complete output fits', () => {
  const samples = ['', 'a', 'abc', 'xyz', 'a★b', '👋', '👋🏽', 'abc🍵abc', '🍵a💡'];
  for (const before of samples) {
    for (const after of samples) {
      const full = getDiff(before, after);
      assert.notEqual(full, null);
      for (const limit of [0, 4, 10, full!.length, full!.length + 1]) {
        assert.equal(getDiff(before, after, limit), full!.length <= limit ? full : null);
      }
    }
  }
});

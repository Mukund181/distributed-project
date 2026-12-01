import assert from 'node:assert/strict';
import test from 'node:test';
import { rupeesToPaisa } from './money.js';

test('wallet amounts are represented as integer paisa', () => {
  assert.equal(rupeesToPaisa(250), 25_000);
  assert.throws(() => rupeesToPaisa(2.5));
});

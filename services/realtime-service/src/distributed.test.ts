import assert from 'node:assert/strict';
import test from 'node:test';
import { BeaconRegistry, LamportClock, VectorClock } from './distributed.js';

test('Lamport receive rule orders a remote event', () => {
  const clock = new LamportClock(4);
  assert.equal(clock.tick(9), 10);
});

test('vector clocks merge each component by maximum', () => {
  const clock = new VectorClock({ chat: 2, media: 1 });
  clock.merge({ chat: 1, media: 5, wallet: 2 });
  assert.deepEqual(clock.tick('chat'), { chat: 3, media: 5, wallet: 2 });
});

test('beacon election chooses the highest healthy priority', () => {
  const registry = new BeaconRegistry(100);
  registry.observe({ nodeId: 'wallet', service: 'wallet', priority: 1, timestamp: 0 }, 1_000);
  registry.observe({ nodeId: 'media', service: 'media', priority: 2, timestamp: 0 }, 1_000);
  assert.equal(registry.snapshot(1_050).coordinator, 'media');
  assert.equal(registry.snapshot(1_200).coordinator, null);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { cloudinaryAdaptiveSources, LamportClock } from './distributed.js';

test('Lamport clock advances after a received timestamp', () => {
  const clock = new LamportClock(3);
  assert.equal(clock.tick(8), 9);
  assert.equal(clock.tick(), 10);
});

test('adaptive URLs retain a non-Cloudinary source', () => {
  assert.deepEqual(cloudinaryAdaptiveSources('https://cdn.example/video.mp4'), [{ quality: 'source', url: 'https://cdn.example/video.mp4' }]);
});

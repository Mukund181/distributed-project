import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { readTurnConfig, rtcConfiguration } from './rtc.js';

test('local deployments can use STUN without a relay', () => {
  assert.equal(readTurnConfig({}), undefined);
  assert.equal(rtcConfiguration(undefined).iceServers.length, 1);
});
test('incomplete or invalid TURN settings fail at startup', () => {
  for (const env of [{ TURN_URLS: 'turn:relay.example' }, { TURN_SECRET: 's'.repeat(32) }, { TURN_URLS: 'https://relay.example', TURN_SECRET: 's'.repeat(32) }]) {
    assert.throws(() => readTurnConfig(env));
  }
});
test('relay credentials expire, are signed for coturn and never expose its secret', () => {
  const secret = 'test-relay-secret-'.repeat(3);
  const config = readTurnConfig({ TURN_URLS: ' turn:relay.example:3478?transport=udp,turn:relay.example:3478?transport=tcp ', TURN_SECRET: secret });
  const result = rtcConfiguration(config, 1_000_000);
  const relay = result.iceServers[1];
  assert.equal(relay.urls.length, 2);
  assert.equal(relay.username?.split(':')[0], '4600');
  assert.equal(relay.credential, createHmac('sha1', secret).update(relay.username!).digest('base64'));
  assert.ok(!JSON.stringify(result).includes(secret));
  assert.notEqual(rtcConfiguration(config, 1_000_000).iceServers[1].username, relay.username);
});

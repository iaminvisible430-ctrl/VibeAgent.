import { test, describe } from 'node:test';
import assert from 'node:assert';
import { MessageDeduplicator, RateLimiter } from '../src/security/validator.js';

describe('Message Deduplication and Rate Limiting', () => {
  test('deduplicates messages by messageId', () => {
    const dedup = new MessageDeduplicator(100, 60);

    assert.strictEqual(dedup.isUnique('msg_001'), true);
    assert.strictEqual(dedup.isUnique('msg_001'), false, 'Duplicate ID must be rejected');
    assert.strictEqual(dedup.isUnique('msg_002'), true);
    assert.strictEqual(dedup.isUnique('msg_001'), false);
  });

  test('enforces per-contact cooldown', () => {
    const limiter = new RateLimiter();
    const contactJid = '15551234567@s.whatsapp.net';

    // First check should pass
    const check1 = limiter.checkLimit(contactJid, {
      perMinutePerContact: 5,
      globalPerMinute: 20,
      cooldownSeconds: 10,
      maxStreak: 3,
    });
    assert.strictEqual(check1.allowed, true);

    // Record that reply was sent
    limiter.recordReply(contactJid);

    // Immediate second check should fail due to cooldown
    const check2 = limiter.checkLimit(contactJid, {
      perMinutePerContact: 5,
      globalPerMinute: 20,
      cooldownSeconds: 10,
      maxStreak: 3,
    });
    assert.strictEqual(check2.allowed, false);
    assert.ok(check2.reason?.includes('cooldown'));
    assert.ok((check2.retryAfterSeconds || 0) > 0);
  });

  test('enforces streak limit to prevent bot ping-pong', () => {
    const limiter = new RateLimiter();
    const contactJid = '15559876543@s.whatsapp.net';

    // Simulate 3 replies without owner intervention
    limiter.recordReply(contactJid);
    limiter.recordReply(contactJid);
    limiter.recordReply(contactJid);

    const check = limiter.checkLimit(contactJid, {
      perMinutePerContact: 10,
      globalPerMinute: 50,
      cooldownSeconds: 0,
      maxStreak: 3,
    });
    assert.strictEqual(check.allowed, false);
    assert.ok(check.reason?.includes('streak'));

    // Human owner replies in chat -> resets streak
    limiter.resetStreak(contactJid);

    const checkAfterReset = limiter.checkLimit(contactJid, {
      perMinutePerContact: 10,
      globalPerMinute: 50,
      cooldownSeconds: 0,
      maxStreak: 3,
    });
    assert.strictEqual(checkAfterReset.allowed, true);
  });
});

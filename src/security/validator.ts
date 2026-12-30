/**
 * Input validation, rate limiting, and deduplication cache.
 */

export interface RateLimitConfig {
  perMinutePerContact: number;
  globalPerMinute: number;
  cooldownSeconds: number;
  dedupCacheSize: number;
}

export class MessageDeduplicator {
  private seenIds = new Map<string, number>();
  private readonly maxSize: number;
  private readonly ttlMs: number;

  constructor(maxSize = 1000, ttlSeconds = 600) {
    this.maxSize = maxSize;
    this.ttlMs = ttlSeconds * 1000;
  }

  /**
   * Returns true if message is unique (not seen before), false if duplicate.
   */
  public isUnique(messageId: string): boolean {
    if (!messageId || typeof messageId !== 'string') return false;

    const now = Date.now();
    this.cleanup(now);

    if (this.seenIds.has(messageId)) {
      return false;
    }

    // Enforce size limit by evicting oldest
    if (this.seenIds.size >= this.maxSize) {
      const oldestKey = this.seenIds.keys().next().value;
      if (oldestKey) {
        this.seenIds.delete(oldestKey);
      }
    }

    this.seenIds.set(messageId, now);
    return true;
  }

  public clear(): void {
    this.seenIds.clear();
  }

  private cleanup(now: number): void {
    for (const [id, timestamp] of this.seenIds.entries()) {
      if (now - timestamp > this.ttlMs) {
        this.seenIds.delete(id);
      } else {
        // Since map preserves insertion order, break on first unexpired
        break;
      }
    }
  }
}

export class RateLimiter {
  private contactTimestamps = new Map<string, number[]>();
  private lastReplyTimestamps = new Map<string, number>();
  private contactStreak = new Map<string, number>();
  private globalTimestamps: number[] = [];

  /**
   * Check if incoming message is permitted under rate limits & cooldowns
   */
  public checkLimit(
    contactJid: string,
    options: {
      perMinutePerContact: number;
      globalPerMinute: number;
      cooldownSeconds: number;
      maxStreak: number;
    }
  ): { allowed: boolean; reason?: string; retryAfterSeconds?: number } {
    const now = Date.now();
    const oneMinuteAgo = now - 60_000;

    // 1. Global rate limit
    this.globalTimestamps = this.globalTimestamps.filter(t => t > oneMinuteAgo);
    if (this.globalTimestamps.length >= options.globalPerMinute) {
      return { allowed: false, reason: 'Global system rate limit reached.' };
    }

    // 2. Per-contact cooldown
    const lastReply = this.lastReplyTimestamps.get(contactJid) || 0;
    const cooldownMs = options.cooldownSeconds * 1000;
    if (now - lastReply < cooldownMs) {
      const remainingSeconds = Math.ceil((cooldownMs - (now - lastReply)) / 1000);
      return {
        allowed: false,
        reason: `Contact is currently in cooldown (${remainingSeconds}s remaining).`,
        retryAfterSeconds: remainingSeconds,
      };
    }

    // 3. Per-contact streak check (prevent rapid bot triggers when owner has not replied)
    const currentStreak = this.contactStreak.get(contactJid) || 0;
    if (currentStreak >= options.maxStreak) {
      return {
        allowed: false,
        reason: `Max unanswered reply streak (${options.maxStreak}) reached. Pausing until owner responds.`,
      };
    }

    // 4. Per-contact minute window
    let timestamps = this.contactTimestamps.get(contactJid) || [];
    timestamps = timestamps.filter(t => t > oneMinuteAgo);
    if (timestamps.length >= options.perMinutePerContact) {
      return {
        allowed: false,
        reason: `Exceeded per-contact limit (${options.perMinutePerContact}/min).`,
      };
    }

    // Record usage
    this.globalTimestamps.push(now);
    timestamps.push(now);
    this.contactTimestamps.set(contactJid, timestamps);

    return { allowed: true };
  }

  /**
   * Record that a reply was successfully sent
   */
  public recordReply(contactJid: string): void {
    const now = Date.now();
    this.lastReplyTimestamps.set(contactJid, now);
    const streak = (this.contactStreak.get(contactJid) || 0) + 1;
    this.contactStreak.set(contactJid, streak);
  }

  /**
   * Reset streak when human owner speaks in the chat
   */
  public resetStreak(contactJid: string): void {
    this.contactStreak.delete(contactJid);
  }

  public resetContact(contactJid: string): void {
    this.contactTimestamps.delete(contactJid);
    this.lastReplyTimestamps.delete(contactJid);
    this.contactStreak.delete(contactJid);
  }

  public clear(): void {
    this.contactTimestamps.clear();
    this.lastReplyTimestamps.clear();
    this.contactStreak.clear();
    this.globalTimestamps = [];
  }
}

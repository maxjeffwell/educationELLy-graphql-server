// Per-user AI usage limits. AI calls cost money and compute, and sign-up is open,
// so each signed-in account gets a fixed allowance per hour and per day.
//
// Counters live in this process (a sliding window per user). With N replicas a user
// can reach up to N times the limit; the hard spending cap is enforced downstream by
// the AI gateway / LiteLLM. Swap the Map for a shared store if exact limits matter.

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const AI_USER_LIMIT_PER_HOUR = parseInt(process.env.AI_USER_LIMIT_PER_HOUR, 10) || 20;
export const AI_USER_LIMIT_PER_DAY = parseInt(process.env.AI_USER_LIMIT_PER_DAY, 10) || 60;

const usage = new Map(); // userId -> timestamps (ms) of counted requests in the last day

// Keep memory bounded: forget users with no requests in the last day.
const sweep = setInterval(() => {
  const cutoff = Date.now() - DAY_MS;
  usage.forEach((stamps, userId) => {
    if (!stamps.length || stamps[stamps.length - 1] < cutoff) usage.delete(userId);
  });
}, HOUR_MS);
if (typeof sweep.unref === 'function') sweep.unref();

/**
 * Count one AI request for a user and say whether it is allowed.
 * A refused request is not counted.
 * @param {string} userId
 * @param {number} [now]
 * @returns {{allowed: boolean, window?: 'hour'|'day', limit?: number, retryAfterMs?: number}}
 */
export const consumeAiRequest = (userId, now = Date.now()) => {
  const key = String(userId);
  const stamps = (usage.get(key) || []).filter((t) => now - t < DAY_MS);
  const lastHour = stamps.filter((t) => now - t < HOUR_MS);

  if (lastHour.length >= AI_USER_LIMIT_PER_HOUR) {
    usage.set(key, stamps);
    return {
      allowed: false,
      window: 'hour',
      limit: AI_USER_LIMIT_PER_HOUR,
      retryAfterMs: lastHour[0] + HOUR_MS - now,
    };
  }
  if (stamps.length >= AI_USER_LIMIT_PER_DAY) {
    usage.set(key, stamps);
    return {
      allowed: false,
      window: 'day',
      limit: AI_USER_LIMIT_PER_DAY,
      retryAfterMs: stamps[0] + DAY_MS - now,
    };
  }

  stamps.push(now);
  usage.set(key, stamps);
  return { allowed: true };
};

// Test helper.
export const resetAiUsage = () => usage.clear();

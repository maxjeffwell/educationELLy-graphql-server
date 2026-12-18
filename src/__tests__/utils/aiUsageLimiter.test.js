import { skip } from 'graphql-resolvers';

describe('per-user AI usage limit', () => {
  let limiter;
  let aiRateLimited;

  beforeAll(() => {
    process.env.AI_USER_LIMIT_PER_HOUR = '3';
    process.env.AI_USER_LIMIT_PER_DAY = '5';
    jest.resetModules();
    // eslint-disable-next-line global-require
    limiter = require('../../utils/aiUsageLimiter');
    // eslint-disable-next-line global-require
    ({ aiRateLimited } = require('../../resolvers/authorization'));
  });

  beforeEach(() => limiter.resetAiUsage());

  it('allows up to the hourly limit, then refuses without counting', () => {
    const t0 = 1_000_000_000_000;
    const results = [0, 1, 2, 3, 4].map((i) => limiter.consumeAiRequest('a', t0 + i));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false, false]);
    expect(results[3].window).toBe('hour');
    expect(results[3].retryAfterMs).toBeGreaterThan(0);
  });

  it('frees hourly slots after an hour but still enforces the daily limit', () => {
    const t0 = 1_000_000_000_000;
    const hour = 60 * 60 * 1000;
    for (let i = 0; i < 3; i += 1) limiter.consumeAiRequest('b', t0 + i);
    // next hour: 2 more allowed (5 per day), then the daily limit applies
    expect(limiter.consumeAiRequest('b', t0 + hour + 10).allowed).toBe(true);
    expect(limiter.consumeAiRequest('b', t0 + hour + 11).allowed).toBe(true);
    const sixth = limiter.consumeAiRequest('b', t0 + hour + 12);
    expect(sixth.allowed).toBe(false);
    expect(sixth.window).toBe('day');
    // a day later everything is available again
    expect(limiter.consumeAiRequest('b', t0 + 25 * hour).allowed).toBe(true);
  });

  it('counts each user separately', () => {
    for (let i = 0; i < 3; i += 1) limiter.consumeAiRequest('c');
    expect(limiter.consumeAiRequest('c').allowed).toBe(false);
    expect(limiter.consumeAiRequest('d').allowed).toBe(true);
  });

  it('resolver guard skips when allowed and returns a GraphQL error when over', () => {
    const ctx = { me: { id: 'e' } };
    expect(aiRateLimited(null, {}, ctx)).toBe(skip);
    aiRateLimited(null, {}, ctx);
    aiRateLimited(null, {}, ctx);
    const over = aiRateLimited(null, {}, ctx);
    expect(over).toBeInstanceOf(Error);
    expect(over.extensions.code).toBe('AI_RATE_LIMITED');
    expect(over.message).toMatch(/AI usage limit reached \(3 per hour\)/);
  });
});

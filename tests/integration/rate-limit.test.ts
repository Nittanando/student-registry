import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/prisma";
import {
  clearRateLimit,
  clientIpFromHeaders,
  hitRateLimit,
  rateLimitKey,
  resetAllRateLimitsForTests,
} from "@/shared/lib/rate-limit";

beforeEach(async () => {
  await resetAllRateLimitsForTests();
});

afterAll(async () => {
  await resetAllRateLimitsForTests();
  await prisma.$disconnect();
});

describe("hitRateLimit (Postgres)", () => {
  it("allows up to max attempts then blocks", async () => {
    const key = rateLimitKey("login", "email", "a@example.com");
    for (let i = 1; i <= 10; i++) {
      const r = await hitRateLimit(key);
      expect(r.allowed).toBe(true);
      expect(r.attempts).toBe(i);
    }
    const blocked = await hitRateLimit(key);
    expect(blocked.allowed).toBe(false);
    expect(blocked.attempts).toBe(11);
    expect(blocked.retry_after_seconds).toBeGreaterThan(0);
    expect(blocked.retry_after_seconds).toBeLessThanOrEqual(900);
  });

  it("is atomic: concurrent hits never exceed the limit", async () => {
    const key = rateLimitKey("login", "ip", "10.0.0.1");
    const results = await Promise.all(Array.from({ length: 25 }, () => hitRateLimit(key)));
    expect(results.filter((r) => r.allowed)).toHaveLength(10);
    expect(new Set(results.map((r) => r.attempts)).size).toBe(25); // 1..25, no lost updates
  });

  it("keeps IP and email keys independent", async () => {
    const ip = rateLimitKey("login", "ip", "10.0.0.2");
    const email = rateLimitKey("login", "email", "b@example.com");
    for (let i = 0; i < 11; i++) await hitRateLimit(ip);
    expect((await hitRateLimit(ip)).allowed).toBe(false);
    expect((await hitRateLimit(email)).allowed).toBe(true);
  });

  it("starts a fresh window once the old one expired", async () => {
    const key = rateLimitKey("register", "ip", "10.0.0.3");
    for (let i = 0; i < 11; i++) await hitRateLimit(key);
    await prisma.$executeRaw`
      UPDATE rate_limits SET window_start = (now() AT TIME ZONE 'UTC') - interval '16 minutes'
      WHERE "key" = ${key}`;
    const r = await hitRateLimit(key);
    expect(r).toMatchObject({ allowed: true, attempts: 1 });
  });

  it("clearRateLimit resets a key", async () => {
    const key = rateLimitKey("login", "email", "c@example.com");
    for (let i = 0; i < 11; i++) await hitRateLimit(key);
    await clearRateLimit(key);
    expect(await hitRateLimit(key)).toMatchObject({ allowed: true, attempts: 1 });
  });

  it("purges long-expired rows opportunistically", async () => {
    await prisma.$executeRaw`
      INSERT INTO rate_limits ("key", attempts, window_start)
      VALUES ('stale:key', 3, (now() AT TIME ZONE 'UTC') - interval '2 hours')`;
    await hitRateLimit(rateLimitKey("login", "ip", "10.0.0.4"));
    expect(await prisma.rateLimit.count({ where: { key: "stale:key" } })).toBe(0);
  });

  it("normalises key values to lower case", () => {
    expect(rateLimitKey("login", "email", "  A@Example.COM ")).toBe("login:email:a@example.com");
  });
});

describe("clientIpFromHeaders", () => {
  it("prefers the first x-forwarded-for entry, then x-real-ip, then unknown", () => {
    expect(clientIpFromHeaders(new Headers({ "x-forwarded-for": "1.1.1.1, 2.2.2.2" }))).toBe("1.1.1.1");
    expect(clientIpFromHeaders(new Headers({ "x-real-ip": "3.3.3.3" }))).toBe("3.3.3.3");
    expect(clientIpFromHeaders(new Headers())).toBe("unknown");
  });
});

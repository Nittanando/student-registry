import { describe, expect, it } from "vitest";
import { signSessionToken, verifySessionToken } from "./session-token";

const SECRET = "x".repeat(40);
const payload = { user_id: "u1", role: "STAFF" as const };

describe("session token", () => {
  it("round-trips a valid token", async () => {
    const token = await signSessionToken(payload, SECRET);
    expect(await verifySessionToken(token, SECRET)).toEqual(payload);
  });

  it("rejects a token signed with a different secret", async () => {
    const token = await signSessionToken(payload, SECRET);
    expect(await verifySessionToken(token, "y".repeat(40))).toBeNull();
  });

  it("rejects an expired token", async () => {
    const token = await signSessionToken(payload, SECRET, 1);
    await new Promise((r) => setTimeout(r, 2100));
    expect(await verifySessionToken(token, SECRET)).toBeNull();
  });

  it("rejects tampered, garbage and missing tokens", async () => {
    const token = await signSessionToken(payload, SECRET);
    expect(await verifySessionToken(token.slice(0, -2) + "xx", SECRET)).toBeNull();
    expect(await verifySessionToken("not-a-jwt", SECRET)).toBeNull();
    expect(await verifySessionToken(undefined, SECRET)).toBeNull();
  });

  it("rejects a token whose role is not a valid role", async () => {
    // Forge a correctly signed token with a bogus role.
    const { SignJWT } = await import("jose");
    const forged = await new SignJWT({ user_id: "u1", role: "ADMIN" })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(SECRET));
    expect(await verifySessionToken(forged, SECRET)).toBeNull();
  });

  it("refuses to sign with a short secret", async () => {
    await expect(signSessionToken(payload, "short")).rejects.toThrow(/32 characters/);
  });
});

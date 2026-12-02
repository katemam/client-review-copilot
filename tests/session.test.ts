import { describe, expect, it } from "vitest";
import { issueToken, verifyToken } from "@/server/session-token";

const secret = "test-secret-that-is-long-enough-to-be-accepted";

describe("signed session cookie", () => {
  it("verifies a token it issued", async () => {
    const { id, token } = await issueToken(secret);
    expect(await verifyToken(token, secret)).toBe(id);
  });

  it("rejects a token signed with another secret", async () => {
    const { token } = await issueToken(secret);
    expect(await verifyToken(token, `${secret}-other`)).toBeNull();
  });

  it("rejects a swapped workspace id", async () => {
    const { token } = await issueToken(secret);
    const forged = `${crypto.randomUUID()}${token.slice(token.indexOf("."))}`;
    expect(await verifyToken(forged, secret)).toBeNull();
  });

  it("rejects malformed values", async () => {
    for (const v of [undefined, "", "abc", "not-a-uuid.sig", "../../etc.x"]) {
      expect(await verifyToken(v, secret)).toBeNull();
    }
  });
});

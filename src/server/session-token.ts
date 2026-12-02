/**
 * Anonymous demo sessions. Each visitor gets a random workspace id in an HttpOnly cookie,
 * signed with HMAC-SHA256 so it cannot be forged or switched to someone else's workspace.
 * Uses Web Crypto only, so it runs in the proxy and in server code alike.
 */
export const SESSION_COOKIE = "crc_session";
export const SESSION_MAX_AGE = 60 * 60 * 24; // 24 hours, after which the workspace is purged

const encoder = new TextEncoder();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function secret(): string {
  const value = process.env.SESSION_SECRET;
  if (value && value.length >= 32) return value;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET must be set (at least 32 characters) in production.");
  }
  return "development-only-secret-do-not-use-in-production";
}

const toBase64Url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function key(value: string) {
  return crypto.subtle.importKey("raw", encoder.encode(value), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

async function signature(id: string, secretValue = secret()): Promise<string> {
  return toBase64Url(await crypto.subtle.sign("HMAC", await key(secretValue), encoder.encode(id)));
}

/** Constant-time comparison so the signature check leaks nothing through timing. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function issueToken(secretValue?: string): Promise<{ id: string; token: string }> {
  const id = crypto.randomUUID();
  return { id, token: `${id}.${await signature(id, secretValue)}` };
}

export async function verifyToken(token: string | undefined, secretValue?: string): Promise<string | null> {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot < 0) return null;
  const id = token.slice(0, dot);
  if (!UUID.test(id)) return null;
  return safeEqual(token.slice(dot + 1), await signature(id, secretValue)) ? id : null;
}

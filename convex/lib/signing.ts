// HMAC-SHA256 signing shared by outgoing webhooks and incoming n8n calls.
// The signed string is `${timestamp}.${body}` so a captured request cannot be
// replayed later (timestamps older than MAX_SKEW_MS are rejected).

export const MAX_SKEW_MS = 5 * 60 * 1000;

function secret(): string {
  const s = process.env.N8N_WEBHOOK_SECRET;
  if (!s || s.length < 32) {
    throw new Error("N8N_WEBHOOK_SECRET must be set (32+ characters)");
  }
  return s;
}

async function hmacHex(message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function sign(body: string, timestamp = Date.now()) {
  return { timestamp: String(timestamp), signature: await hmacHex(`${timestamp}.${body}`) };
}

export async function verify(
  body: string,
  timestamp: string | null,
  signature: string | null,
  now = Date.now(),
): Promise<boolean> {
  if (!timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > MAX_SKEW_MS) return false;
  return timingSafeEqual(await hmacHex(`${timestamp}.${body}`), signature);
}

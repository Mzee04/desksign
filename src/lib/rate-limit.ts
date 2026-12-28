import { NextResponse } from "next/server";

/**
 * Small in-memory, per-IP rate limit for the paid Sign-Speak proxy routes.
 * Once a key with credits is configured, anyone who finds the deployed URL could
 * otherwise spend the account's credits. Serverless instances each keep their own
 * window, so this is a speed bump, not a hard quota.
 */
const WINDOW_MS = 60_000;
const hits = new Map<string, number[]>();

export const RATE_LIMITS = {
  secret: 10,
  speech: 30,
  generations: 40,
  translations: 10,
} as const;

export function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export function checkRateLimit(
  key: string,
  limit: number,
  now = Date.now()
): { ok: boolean; retryAfterSec: number } {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= limit) {
    hits.set(key, recent);
    const retryAfterSec = Math.max(1, Math.ceil((WINDOW_MS - (now - recent[0]!)) / 1000));
    return { ok: false, retryAfterSec };
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) {
    for (const [k, v] of hits) {
      if (v.every((t) => now - t >= WINDOW_MS)) hits.delete(k);
    }
  }
  return { ok: true, retryAfterSec: 0 };
}

export function resetRateLimits(): void {
  hits.clear();
}

/** Returns a 429 response when the caller is over the limit, otherwise null. */
export function enforceRateLimit(
  request: Request,
  route: keyof typeof RATE_LIMITS
): NextResponse | null {
  const { ok, retryAfterSec } = checkRateLimit(`${route}:${clientIp(request)}`, RATE_LIMITS[route]);
  if (ok) return null;
  return NextResponse.json(
    {
      error: {
        code: "rate_limited",
        message: "Too many requests from this device. Please wait a moment and try again.",
      },
    },
    { status: 429, headers: { "Retry-After": String(retryAfterSec) } }
  );
}

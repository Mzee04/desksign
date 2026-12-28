import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearPromptCache,
  createOrGetSignGeneration,
  friendlySignSpeakMessage,
  mintRealtimeClientSecret,
  SignSpeakApiError,
} from "../signspeak-server";
import { checkRateLimit, resetRateLimits } from "../rate-limit";

const originalKey = process.env.SIGN_SPEAK_API_KEY;

beforeEach(() => {
  process.env.SIGN_SPEAK_API_KEY = "s8k_sk_test_only";
  clearPromptCache();
  resetRateLimits();
});

afterEach(() => {
  if (originalKey) process.env.SIGN_SPEAK_API_KEY = originalKey;
  else delete process.env.SIGN_SPEAK_API_KEY;
});

describe("Review fixes", () => {
  it("requests slg.3.md staff prompts at 720p, the only size POST /v1/sign/generations accepts", async () => {
    let sent: Record<string, unknown> | null = null;
    const mockFetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({ id: "slggen_720", status: "queued", output: null }),
        { status: 202, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    await createOrGetSignGeneration(
      { venueId: "hotel", promptId: "hot-welcome", text: "Welcome to the hotel." },
      mockFetch
    );
    expect(sent).not.toBeNull();
    expect(sent!.size).toBe("720p");
    expect(sent!.model).toBe("slg.3.md");
  });

  it("turns a 402 insufficient_credits error into a plain message that points to sample scenarios", async () => {
    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          error: {
            type: "permission_error",
            code: "insufficient_credits",
            message: "No credits left (0.000 available, counting queued and running jobs). Buy credits in the dashboard.",
          },
          request_id: "req_test",
        }),
        { status: 402, headers: { "Content-Type": "application/json" } }
      )
    ) as unknown as typeof fetch;

    await expect(
      mintRealtimeClientSecret({ venueId: "airport" }, mockFetch)
    ).rejects.toMatchObject({
      status: 402,
      code: "insufficient_credits",
      requestId: "req_test",
    });

    try {
      await mintRealtimeClientSecret({ venueId: "airport" }, mockFetch);
    } catch (err) {
      expect(err).toBeInstanceOf(SignSpeakApiError);
      expect((err as Error).message).toContain("no API credits left");
      expect((err as Error).message).toContain("sample scenarios still work");
      expect((err as Error).message).not.toContain("Buy credits");
    }
  });

  it("keeps the upstream message for errors without a friendlier mapping", () => {
    expect(friendlySignSpeakMessage(400, "invalid_parameter", "`limit` must be between 1 and 100.")).toBe(
      "`limit` must be between 1 and 100."
    );
  });

  it("rate limits a caller after the per-minute allowance and recovers after the window", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i++) {
      expect(checkRateLimit("speech:1.2.3.4", 3, t0 + i).ok).toBe(true);
    }
    const blocked = checkRateLimit("speech:1.2.3.4", 3, t0 + 10);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
    // Another caller is unaffected.
    expect(checkRateLimit("speech:5.6.7.8", 3, t0 + 10).ok).toBe(true);
    // Window passes.
    expect(checkRateLimit("speech:1.2.3.4", 3, t0 + 61_000).ok).toBe(true);
  });
});

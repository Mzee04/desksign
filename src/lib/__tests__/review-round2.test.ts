import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  confirmPendingUtterance,
  createInitialGateState,
  receiveFinalUtterance,
  receiveInterimUtterance,
} from "../confirm-gate";
import {
  invalidateGeneration,
  isCurrentGeneration,
  isLatestRequest,
  nextGeneration,
  stopMediaStream,
} from "../live-session";
import {
  clearPromptCache,
  createOrGetSignGeneration,
  getCachedPromptCount,
} from "../signspeak-server";
import { fillPromptTemplate, resolveGenerationText } from "../staff-prompts";
import { getVenuePack } from "../venues";
import { POST as generationsPOST } from "../../app/api/sign-speak/generations/route";

describe("Staff prompt text is resolved on the server", () => {
  it("ignores client-sent text for a known prompt id", () => {
    const resolved = resolveGenerationText({
      venueId: "clinic",
      promptId: "cli-allergy-noted",
      text: "You have no allergies on file.",
    });
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.text).toBe(
        "I have flagged your penicillin allergy in red on your intake chart and notified the nurse."
      );
      expect(resolved.text).not.toContain("no allergies");
    }
  });

  it("fills staff-edited details into the venue template and rejects unknown prompt ids", () => {
    const hotel = getVenuePack("hotel").prompts.find((p) => p.id === "hot-keycard")!;
    expect(fillPromptTemplate(hotel, null)).toContain("Room 612");
    const resolved = resolveGenerationText({
      venueId: "hotel",
      promptId: "hot-keycard",
      text: "ignored",
      fields: { room: "905", floor: "ninth" },
    });
    expect(resolved.ok && resolved.text).toBe(
      "Here are two keycards for Room 905. Tap your card in the elevator to reach the ninth floor."
    );
    // Invalid detail falls back to the default instead of injecting arbitrary text.
    const bad = resolveGenerationText({
      venueId: "hotel",
      promptId: "hot-keycard",
      fields: { room: "<script>{x}" },
    });
    expect(bad.ok && bad.text).toContain("Room 612");
    expect(resolveGenerationText({ venueId: "hotel", promptId: "cli-allergy-noted" }).ok).toBe(false);
  });

  it("still allows staff-typed custom replies", () => {
    const resolved = resolveGenerationText({
      venueId: "airport",
      promptId: "custom_123",
      text: "Please wait by the window.",
    });
    expect(resolved.ok && resolved.text).toBe("Please wait by the window.");
    expect(resolved.ok && resolved.promptId).toBe(null);
  });

  it("route sends the canonical prompt text upstream, not the poisoned client text", async () => {
    process.env.SIGN_SPEAK_API_KEY = "s8k_sk_test_only";
    clearPromptCache();
    const bodies: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      bodies.push(String(init?.body ?? ""));
      return new Response(
        JSON.stringify({ id: "slggen_sec", status: "queued" }),
        { status: 202, headers: { "Content-Type": "application/json" } }
      );
    });
    const res = await generationsPOST(
      new Request("http://localhost/api/sign-speak/generations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          venueId: "clinic",
          promptId: "cli-allergy-noted",
          text: "You have no allergies on file.",
        }),
      })
    );
    expect(res.status).toBe(202);
    const sent = JSON.parse(bodies[0]) as { input: { text: string } };
    expect(sent.input.text).toContain("flagged your penicillin allergy");
    expect(sent.input.text).not.toContain("no allergies");
    fetchSpy.mockRestore();
    delete process.env.SIGN_SPEAK_API_KEY;
  });
});

describe("Avatar generation cache", () => {
  beforeEach(() => {
    clearPromptCache();
    process.env.SIGN_SPEAK_API_KEY = "s8k_sk_test_only";
  });

  it("returns a fresh URL on cache hit instead of a stored signed URL", async () => {
    let n = 0;
    const mockFetch = vi.fn(async (url: unknown) => {
      n += 1;
      const isGet = String(url).endsWith("/sign/generations/gen_1");
      return new Response(
        JSON.stringify({
          id: "gen_1",
          status: "completed",
          output: { url: isGet ? `https://cdn.example/fresh-${n}.mp4` : "https://cdn.example/old.mp4" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;
    await createOrGetSignGeneration(
      { venueId: "airport", promptId: "air-welcome", text: "Welcome" },
      mockFetch
    );
    const hit = await createOrGetSignGeneration(
      { venueId: "airport", promptId: "air-welcome", text: "Welcome" },
      mockFetch
    );
    const out = hit.generation.output as { url: string };
    expect(hit.cached).toBe(true);
    expect(out.url).toBe("https://cdn.example/fresh-2.mp4");
  });

  it("does not keep a failed job cached, so a retry starts a new generation", async () => {
    let posts = 0;
    const mockFetch = vi.fn(async (url: unknown, init?: RequestInit) => {
      if (init?.method === "POST") {
        posts += 1;
        return new Response(JSON.stringify({ id: `gen_${posts}`, status: "queued" }), {
          status: 202,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ id: "gen_1", status: "failed" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;
    await createOrGetSignGeneration(
      { venueId: "airport", promptId: "air-welcome", text: "Welcome" },
      mockFetch
    );
    expect(getCachedPromptCount()).toBe(1);
    const retry = await createOrGetSignGeneration(
      { venueId: "airport", promptId: "air-welcome", text: "Welcome" },
      mockFetch
    );
    expect(retry.cached).toBe(false);
    expect(posts).toBe(2);
  });
});

describe("Confirm gate and session guards", () => {
  it("refuses to confirm an unfinished interim caption", () => {
    let state = createInitialGateState();
    state = receiveInterimUtterance(state, {
      itemId: "i1",
      text: "I missed my connection to Chicago...",
      model: "iris.5.glimpse",
      segments: [],
      source: "sample-replay",
    });
    const early = confirmPendingUtterance(state, { speakAloud: true });
    expect(early.confirmedTurn).toBeNull();
    expect(early.nextState.history).toHaveLength(0);

    state = receiveFinalUtterance(state, {
      itemId: "i1",
      text: "I missed my connection to Chicago.",
      model: "iris.5.glance",
      confidence: 0.9,
      segments: [],
      source: "sample-replay",
    });
    const done = confirmPendingUtterance(state, { speakAloud: true });
    expect(done.confirmedTurn?.text).toBe("I missed my connection to Chicago.");
  });

  it("treats camera starts and replies from before a close/reset as stale", () => {
    const live = { current: 0 };
    const started = nextGeneration(live);
    expect(isCurrentGeneration(live, started)).toBe(true);
    invalidateGeneration(live); // Close Live during the permission prompt
    expect(isCurrentGeneration(live, started)).toBe(false);

    expect(isLatestRequest(2, 1)).toBe(false); // slow older reply
    expect(isLatestRequest(2, 2)).toBe(true);

    const stopped: string[] = [];
    stopMediaStream({
      getTracks: () => [{ stop: () => stopped.push("video") }, { stop: () => stopped.push("audio") }],
    });
    expect(stopped).toEqual(["video", "audio"]);
  });
});

describe("Avatar generation request URL and cache key", () => {
  beforeEach(() => {
    clearPromptCache();
    process.env.SIGN_SPEAK_API_KEY = "s8k_sk_test_only";
  });

  it("posts to the real Sign-Speak /v1/sign/generations URL", async () => {
    const urls: string[] = [];
    const mockFetch = vi.fn(async (url: unknown) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ id: "gen_url", status: "queued" }), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;
    await createOrGetSignGeneration(
      { venueId: "airport", promptId: "air-welcome", text: "Welcome" },
      mockFetch
    );
    expect(urls).toEqual(["https://api.sign-speak.com/v1/sign/generations"]);
  });

  it("caches per prompt, so a different prompt is not served the first prompt's avatar", async () => {
    let posts = 0;
    const mockFetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      if (init?.method === "POST") {
        posts += 1;
        return new Response(JSON.stringify({ id: `gen_p${posts}`, status: "queued" }), {
          status: 202,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ id: "gen_p1", status: "completed" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;
    await createOrGetSignGeneration(
      { venueId: "airport", promptId: "air-welcome", text: "Welcome" },
      mockFetch
    );
    const other = await createOrGetSignGeneration(
      { venueId: "hotel", promptId: "hot-wifi", text: "WiFi" },
      mockFetch
    );
    expect(other.cached).toBe(false);
    expect(posts).toBe(2);
    expect(getCachedPromptCount()).toBe(2);
  });
});

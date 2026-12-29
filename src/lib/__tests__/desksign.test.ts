import { describe, expect, it, beforeEach, vi } from "vitest";
import {
  applySuggestedEdit,
  confirmPendingUtterance,
  createInitialGateState,
  discardPendingUtterance,
  editPendingUtterance,
  LOW_CONFIDENCE_THRESHOLD,
  receiveFinalUtterance,
  receiveInterimUtterance,
  shouldRecommendInterpreter,
} from "../confirm-gate";
import { SAMPLE_SCENARIOS } from "../scenarios";
import {
  buildRealtimeSessionPayload,
  clearPromptCache,
  createOrGetSignGeneration,
  createSignTranslation,
  getCachedPromptCount,
  isLiveConfigured,
  SignSpeakConfigError,
  uploadSignVideoFile,
} from "../signspeak-server";
import { buildTrickleIceSdpFragment } from "../signspeak-webrtc";
import { getVenuePack, VENUE_LIST, VENUE_PACKS } from "../venues";

describe("Venue Hint Packs & Pre-Cached ASL Prompts", () => {
  it("provides all 4 front-desk venues with non-empty hint packs and 6 prompts each", () => {
    expect(VENUE_LIST.map((v) => v.id)).toEqual([
      "airport",
      "hotel",
      "clinic",
      "retail",
    ]);
    for (const v of VENUE_LIST) {
      expect(v.hintTerms.length).toBeGreaterThanOrEqual(10);
      expect(v.hintString).toContain(v.name);
      expect(v.prompts.length).toBe(6);
      for (const p of v.prompts) {
        expect(p.englishText.length).toBeGreaterThan(10);
        expect(p.aslGloss.length).toBeGreaterThan(5);
      }
    }
  });

  it("falls back safely to airport for unknown venue ids", () => {
    expect(getVenuePack("unknown").id).toBe("airport");
  });
});

describe("3 Scripted 1-Click Sample Scenarios", () => {
  it("ships 3 distinct scenarios with clearly labelled sample replay notes and valid prompt references", () => {
    expect(SAMPLE_SCENARIOS.length).toBe(3);
    for (const sc of SAMPLE_SCENARIOS) {
      expect(sc.consentNote).toContain("SAMPLE REPLAY");
      expect(sc.steps.length).toBeGreaterThanOrEqual(2);
      const finalStep = sc.steps[sc.steps.length - 1];
      expect(finalStep.kind).toBe("deaf_final");
      if (finalStep.suggestedPromptId) {
        const venue = VENUE_PACKS[sc.venueId];
        expect(
          venue.prompts.some((p) => p.id === finalStep.suggestedPromptId)
        ).toBe(true);
      }
    }
  });
});

describe("Confirm-Before-Speak Gate", () => {
  it("keeps interim and final utterances private until explicitly confirmed", () => {
    let state = createInitialGateState();
    state = receiveInterimUtterance(state, {
      itemId: "item_1",
      text: "I missed my flight",
      model: "iris.5.glimpse",
      segments: [{ id: "s1", start: 0, end: 1.1, status: "tentative", text: "I missed my flight" }],
      source: "sample-replay",
    });
    expect(state.history).toHaveLength(0);
    expect(state.pending?.isFinal).toBe(false);

    state = receiveFinalUtterance(state, {
      itemId: "item_1",
      text: "I missed my flight at Gate B40",
      model: "iris.5.glance",
      confidence: 0.84,
      segments: [{ id: "s1", start: 0, end: 2.0, status: "final", text: "I missed my flight at Gate B40" }],
      source: "sample-replay",
      suggestedEdit: { from: "Gate B40", to: "Gate B14", reason: "Fingerspelling slip" },
    });
    expect(state.history).toHaveLength(0);

    state = applySuggestedEdit(state);
    expect(state.pending?.editedText).toBe("I missed my flight at Gate B14");

    const { nextState, confirmedTurn } = confirmPendingUtterance(state, {
      speakAloud: true,
      timestamp: "11:45 PM",
    });
    expect(confirmedTurn).not.toBeNull();
    expect(confirmedTurn?.wasEditedBeforeSpeak).toBe(true);
    expect(confirmedTurn?.wasSpokenAloud).toBe(true);
    expect(confirmedTurn?.text).toBe("I missed my flight at Gate B14");
    expect(nextState.pending).toBeNull();
    expect(nextState.history).toHaveLength(1);
    expect(nextState.spokenCount).toBe(1);
  });

  it("discards pending utterance without adding anything to staff history", () => {
    let state = createInitialGateState();
    state = receiveFinalUtterance(state, {
      itemId: "item_2",
      text: "Wrong recognition",
      model: "iris.5.glimpse",
      confidence: 0.42,
      segments: [],
      source: "live-webrtc",
    });
    state = editPendingUtterance(state, "Still wrong");
    state = discardPendingUtterance(state);
    expect(state.pending).toBeNull();
    expect(state.history).toHaveLength(0);
    expect(state.discardedCount).toBe(1);
  });

  it("recommends Certified Interpreter below LOW_CONFIDENCE_THRESHOLD or in clinic setting", () => {
    let state = createInitialGateState();
    state = receiveFinalUtterance(state, {
      itemId: "item_3",
      text: "Allergic to pencil",
      model: "iris.5.glance",
      confidence: LOW_CONFIDENCE_THRESHOLD - 0.07,
      segments: [],
      source: "sample-replay",
    });
    const rec = shouldRecommendInterpreter(state.pending, "airport");
    expect(rec.recommend).toBe(true);
    expect(rec.reason).toContain("58%");

    const clinicRec = shouldRecommendInterpreter(
      { ...state.pending!, confidence: 0.92 },
      "clinic"
    );
    expect(clinicRec.recommend).toBe(true);
  });
});

describe("Sign-Speak /v1 Server Client & WebRTC Helpers", () => {
  const originalKey = process.env.SIGN_SPEAK_API_KEY;

  beforeEach(() => {
    clearPromptCache();
    delete process.env.SIGN_SPEAK_API_KEY;
  });

  it("reports keyless mode cleanly and throws SignSpeakConfigError when key is absent", async () => {
    expect(isLiveConfigured()).toBe(false);
    await expect(
      createSignTranslation({
        venueId: "airport",
        input: { url: "https://example.com/sign.mp4" },
      })
    ).rejects.toBeInstanceOf(SignSpeakConfigError);
  });

  it("builds valid /v1/realtime/client_secrets payload with kiosk priority metadata and venue asr.hint", () => {
    const { body, betaHeader } = buildRealtimeSessionPayload({
      venueId: "hotel",
      slrModel: "iris.5.glimpse",
      continuous: true,
      signActivityDetection: true,
    });
    // Per docs.sign-speak.com: continuous/SAD upgrades final model from glimpse to glance
    const session = body.session as Record<string, Record<string, unknown>>;
    expect(session.slr.model).toBe("iris.5.glance");
    expect(session.asr.hint).toContain("Hotel Front Desk");
    expect(session.metadata).toEqual({
      kiosk: true,
      venue: "hotel",
      app: "desksign",
    });
    expect(betaHeader).toBe("slr-continuous, sign-activity-detection");
  });

  it("sends purpose BEFORE file on POST /v1/files per Sign-Speak API requirement", async () => {
    process.env.SIGN_SPEAK_API_KEY = "s8k_sk_test_only";
    let capturedForm: FormData | null = null;
    const mockFetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      capturedForm = init?.body as FormData;
      return new Response(JSON.stringify({ id: "file_123", status: "ready" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const res = await uploadSignVideoFile(
      new Blob(["fake-video"], { type: "video/webm" }),
      "clip.webm",
      mockFetch
    );
    expect(res.id).toBe("file_123");
    expect(capturedForm).not.toBeNull();
    const keys = Array.from(capturedForm!.keys());
    expect(keys[0]).toBe("purpose");
    expect(keys[1]).toBe("file");
    // Sign-Speak accepts only "input" or "fine_tune" as purpose.
    expect(capturedForm!.get("purpose")).toBe("input");

    if (originalKey) process.env.SIGN_SPEAK_API_KEY = originalKey;
  });

  it("caches pre-generated staff ASL prompts by venue:promptId:avatar", async () => {
    process.env.SIGN_SPEAK_API_KEY = "s8k_sk_test_only";
    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          id: "slggen_001",
          object: "sign.generation",
          status: "completed",
          output: { url: "https://cdn.sign-speak.com/prompt.mp4" },
        }),
        { status: 202, headers: { "Content-Type": "application/json" } }
      )
    ) as unknown as typeof fetch;

    const first = await createOrGetSignGeneration(
      { venueId: "airport", promptId: "air-welcome", text: "Welcome to Gate Desk B." },
      mockFetch
    );
    expect(first.cached).toBe(false);
    expect(getCachedPromptCount()).toBe(1);

    const second = await createOrGetSignGeneration(
      { venueId: "airport", promptId: "air-welcome", text: "Welcome to Gate Desk B." },
      mockFetch
    );
    expect(second.cached).toBe(true);
    // Cache hit re-reads the job so the returned video URL is freshly signed.
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(String((mockFetch as unknown as { mock: { calls: unknown[][] } }).mock.calls[1][0])).toContain(
      "/sign/generations/slggen_001"
    );

    if (originalKey) process.env.SIGN_SPEAK_API_KEY = originalKey;
  });

  it("formats RFC 8840 trickle-ICE SDP fragments cleanly", () => {
    const frag = buildTrickleIceSdpFragment(
      [
        { candidate: "candidate:1 1 udp 2122260223 192.0.2.1 54400 typ host", sdpMid: "0" },
        { candidate: "candidate:2 1 udp 2122260223 192.0.2.1 54402 typ host", sdpMid: "1" },
        null,
      ],
      (mid) => (mid === "1" ? "video" : "audio")
    );
    expect(frag).toContain("m=audio 9 UDP/TLS/RTP/SAVPF 0\r\na=mid:0\r\na=candidate:1");
    expect(frag).toContain("m=video 9 UDP/TLS/RTP/SAVPF 0\r\na=mid:1\r\na=candidate:2");
    expect(frag).toContain("a=end-of-candidates\r\n");
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetDailyBudget } from "../daily-budget";
import { resetRateLimits } from "../rate-limit";
import { clearPromptCache } from "../signspeak-server";
import { SignSpeakWebRTCClient } from "../signspeak-webrtc";
import type { RealtimeClientSecretResponse } from "../types";
import { POST as speech } from "../../app/api/sign-speak/speech/route";
import { POST as secret } from "../../app/api/sign-speak/realtime/secret/route";
import { POST as generations } from "../../app/api/sign-speak/generations/route";

function post(body: string, ip = "10.0.0.1") {
  return new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
    body,
  });
}

beforeEach(() => {
  vi.stubEnv("SIGN_SPEAK_API_KEY", "s8k_sk_test_only");
  vi.stubEnv("DESKSIGN_DAILY_REQUEST_LIMIT", "2");
  resetDailyBudget();
  resetRateLimits();
  clearPromptCache();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  resetDailyBudget();
  resetRateLimits();
  clearPromptCache();
});

describe("API budget and request validation", () => {
  it.each(["null", "[]", '"text"', "42", "true", "{bad", ""])(
    "returns 400 for invalid body %j on every paid route",
    async (body) => {
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      for (const route of [speech, secret, generations]) {
        const res = await route(post(body));
        expect(res.status).toBe(400);
      }
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it("shares one daily budget across paid routes and callers, while serving cached results", async () => {
    const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const url = String(_url);
      if (url.endsWith("/audio/speech")) return new Response(new Uint8Array([1, 2, 3]));
      return Response.json({
        id: "gen_1",
        status: init?.method === "POST" ? "completed" : "completed",
        output: { url: "https://example.com/video.mp4" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const avatar = JSON.stringify({ venueId: "airport", promptId: "air-welcome" });
    expect((await generations(post(avatar))).status).toBe(202);
    expect((await speech(post(JSON.stringify({ input: "Hello" })))).status).toBe(200);

    const blocked = await secret(post(JSON.stringify({ venueId: "airport" }), "10.0.0.2"));
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error.code).toBe("daily_limit_reached");
    expect((await speech(post(JSON.stringify({ input: "Different" })))).status).toBe(429);
    expect(
      (await generations(post(JSON.stringify({ venueId: "airport", text: "A custom reply" })))).status
    ).toBe(429);

    expect((await speech(post(JSON.stringify({ input: "Hello" })))).status).toBe(200);
    const cached = await generations(post(avatar));
    expect(cached.status).toBe(200);
    expect((await cached.json()).cached).toBe(true);

    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.now() + 24 * 60 * 60 * 1000));
    expect((await speech(post(JSON.stringify({ input: "Next day" })))).status).toBe(200);
  });
});

class FakePeer {
  static last: FakePeer;
  connectionState = "new";
  onconnectionstatechange: (() => void) | null = null;
  ontrack = null;
  onicecandidate = null;
  localDescription = { sdp: "offer" };
  channel = {
    readyState: "open",
    onmessage: null as null | ((e: { data: string }) => void),
    close: vi.fn(),
    send: vi.fn(),
  };
  constructor() {
    FakePeer.last = this;
  }
  createDataChannel() {
    return this.channel;
  }
  addTrack() {}
  addTransceiver() {}
  getTransceivers() {
    return [];
  }
  async createOffer() {
    return { sdp: "offer" };
  }
  async setLocalDescription() {}
  async setRemoteDescription() {}
  close = vi.fn();
}

describe("WebRTC cleanup", () => {
  const payload = {
    client_secret: { value: "test-client-secret", expires_at: 0 },
    ice_servers: [],
  } as unknown as RealtimeClientSecretResponse;

  function setup() {
    const track = { stop: vi.fn() };
    const stream = {
      getAudioTracks: () => [track],
      getVideoTracks: () => [],
      getTracks: () => [track],
    } as unknown as MediaStream;
    const callbacks = {
      onStatus: vi.fn(),
      onSlrDelta: vi.fn(),
      onSlrDone: vi.fn(),
      onError: vi.fn(),
      onEnded: vi.fn(),
    };
    vi.stubGlobal("RTCPeerConnection", FakePeer);
    const opened = () =>
      new Response("answer", {
        status: 201,
        headers: { Location: "/v1/realtime/calls/call_1" },
      });
    return { track, stream, callbacks, opened };
  }

  it.each(["fatal", "session.ended", "failed", "disconnected"])(
    "releases media when the session ends because of %s",
    async (kind) => {
      vi.useFakeTimers();
      const { track, stream, callbacks, opened } = setup();
      const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) =>
        init?.method === "POST" ? opened() : new Response(null, { status: 204 })
      );
      vi.stubGlobal("fetch", fetchMock);
      const client = new SignSpeakWebRTCClient(callbacks);
      await client.connect(payload, stream);
      const pc = FakePeer.last;
      const lateMessage = pc.channel.onmessage!;
      const lateConnection = pc.onconnectionstatechange!;

      if (kind === "fatal") {
        lateMessage({ data: JSON.stringify({ type: "error", error: { fatal: true, message: "Fatal" } }) });
      } else if (kind === "session.ended") {
        lateMessage({ data: JSON.stringify({ type: "session.ended", reason: "hung_up" }) });
      } else {
        pc.connectionState = kind;
        lateConnection();
        if (kind === "disconnected") {
          expect(track.stop).not.toHaveBeenCalled();
          await vi.advanceTimersByTimeAsync(5000);
        }
      }

      expect(track.stop).toHaveBeenCalled();
      expect(pc.close).toHaveBeenCalled();
      expect(callbacks.onEnded).toHaveBeenCalledTimes(1);

      const count = callbacks.onStatus.mock.calls.length;
      lateMessage({ data: JSON.stringify({ type: "session.admitted" }) });
      lateConnection();
      expect(callbacks.onStatus.mock.calls.length).toBe(count);
    }
  );

  it("hangs up a call that finishes opening after cancellation", async () => {
    const { track, stream, callbacks, opened } = setup();
    let finish!: (r: Response) => void;
    const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
      if (init?.method === "POST") {
        return await new Promise<Response>((resolve) => {
          finish = resolve;
        });
      }
      return new Response(null, { status: 204 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const client = new SignSpeakWebRTCClient(callbacks);
    const connecting = client.connect(payload, stream);
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));

    await client.disconnect();
    expect(track.stop).toHaveBeenCalled();
    finish(opened());
    await connecting;

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.sign-speak.com/v1/realtime/calls/call_1",
      expect.objectContaining({ method: "DELETE" })
    );
  });
});

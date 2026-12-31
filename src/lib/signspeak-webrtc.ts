import type {
  RealtimeClientSecretResponse,
  SignSpeakRecognitionModel,
  SlrTranscriptSegment,
} from "./types";

export interface IceCandidateLike {
  candidate: string;
  sdpMid: string | null;
}

/**
 * Pure RFC 8840 trickle-ICE SDP fragment builder matching Sign-Speak's
 * PATCH /v1/realtime/calls/{id} (Content-Type: application/trickle-ice-sdpfrag).
 */
export function buildTrickleIceSdpFragment(
  candidates: Array<IceCandidateLike | null>,
  resolveKind: (mid: string) => "audio" | "video"
): string | null {
  if (candidates.length === 0) return null;

  const byMid = new Map<string, string[]>();
  let done = false;

  for (const c of candidates) {
    if (!c || !c.candidate) {
      done = true;
      continue;
    }
    const mid = c.sdpMid ?? "0";
    if (!byMid.has(mid)) byMid.set(mid, []);
    byMid.get(mid)!.push(`a=${c.candidate}`);
  }

  const lines: string[] = [];
  for (const [mid, midCandidates] of byMid) {
    const kind = resolveKind(mid);
    lines.push(`m=${kind} 9 UDP/TLS/RTP/SAVPF 0`, `a=mid:${mid}`, ...midCandidates);
  }
  if (done) {
    lines.push("a=end-of-candidates");
  }
  if (lines.length === 0) return null;
  return lines.join("\r\n") + "\r\n";
}

export type RealtimeSessionStatus =
  | "idle"
  | "minting"
  | "connecting"
  | "waiting"
  | "admitted"
  | "error"
  | "closed";

export interface SignSpeakRealtimeCallbacks {
  onStatus: (status: RealtimeSessionStatus, detail?: string, queuePosition?: number | null) => void;
  onSlrDelta: (event: {
    item_id: string;
    model: SignSpeakRecognitionModel;
    text: string;
    segments: SlrTranscriptSegment[];
  }) => void;
  onSlrDone: (event: {
    item_id: string;
    model: SignSpeakRecognitionModel;
    text: string;
    confidence: number | null;
    segments: SlrTranscriptSegment[];
  }) => void;
  onAsrDelta?: (event: { item_id: string; text: string }) => void;
  onAsrDone?: (event: { item_id: string; text: string }) => void;
  onSlgStream?: (stream: MediaStream) => void;
  onUsageUpdate?: (inputSeconds: number) => void;
  onError: (message: string) => void;
  onEnded?: () => void;
}

export class SignSpeakWebRTCClient {
  private pc: RTCPeerConnection | null = null;
  private eventsChannel: RTCDataChannel | null = null;
  private localStream: MediaStream | null = null;
  private callUrl: string | null = null;
  private clientSecret: string | null = null;
  private pendingCandidates: Array<RTCIceCandidate | null> = [];
  private callbacks: SignSpeakRealtimeCallbacks;
  private closed = false;
  private disconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(callbacks: SignSpeakRealtimeCallbacks) {
    this.callbacks = callbacks;
  }

  async connect(
    secretPayload: RealtimeClientSecretResponse,
    stream: MediaStream,
    apiBase = "https://api.sign-speak.com/v1"
  ): Promise<void> {
    if (this.isClosed()) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.localStream = stream;
    const clientSecret = secretPayload.client_secret.value;
    this.clientSecret = clientSecret;
    this.callbacks.onStatus("connecting", "Opening WebRTC peer connection…");

    const pc = new RTCPeerConnection({
      iceServers: secretPayload.ice_servers as RTCIceServer[],
    });
    this.pc = pc;

    const events = pc.createDataChannel("sign-speak-events");
    this.eventsChannel = events;
    events.onmessage = (e) => {
      if (this.isClosed()) return;
      try {
        this.handleServerEvent(JSON.parse(String(e.data)));
      } catch {
        // Ignore malformed frame
      }
    };

    pc.ontrack = (evt) => {
      if (!this.isClosed() && evt.streams[0] && this.callbacks.onSlgStream) {
        this.callbacks.onSlgStream(evt.streams[0]);
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.isClosed()) return;
      const state = pc.connectionState;
      if (state === "failed" || state === "closed") {
        this.endSession("Live connection lost. Start live camera signing again or use a sample scenario.", true);
      } else if (state === "disconnected") {
        // A brief disconnection can recover; close the session if it does not.
        if (this.disconnectTimer === null) {
          this.disconnectTimer = setTimeout(() => {
            this.disconnectTimer = null;
            if (!this.isClosed() && pc.connectionState !== "connected") {
              this.endSession("Live connection lost. Start live camera signing again or use a sample scenario.", true);
            }
          }, 5000);
        }
      } else if (state === "connected" && this.disconnectTimer !== null) {
        clearTimeout(this.disconnectTimer);
        this.disconnectTimer = null;
      }
    };

    // Per Sign-Speak /v1/realtime/calls docs: audio section MUST precede video section.
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length > 0) {
      audioTracks.forEach((t) => pc.addTrack(t, stream));
    } else {
      pc.addTransceiver("audio");
    }
    stream.getVideoTracks().forEach((t) => pc.addTrack(t, stream));

    pc.onicecandidate = ({ candidate }) => {
      if (this.isClosed()) return;
      this.pendingCandidates.push(candidate);
      if (this.callUrl) {
        void this.trickleIce();
      }
    };

    const offer = await pc.createOffer();
    if (this.isClosed()) return;
    await pc.setLocalDescription(offer);
    if (this.isClosed()) return;

    const res = await fetch(`${apiBase.replace(/\/+$/, "")}/realtime/calls`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${clientSecret}`,
        "Content-Type": "application/sdp",
      },
      body: pc.localDescription?.sdp ?? offer.sdp ?? "",
    });

    const locationHeader = res.headers.get("Location");
    const callUrl =
      res.status === 201 && locationHeader
        ? new URL(locationHeader, new URL(apiBase).origin).toString()
        : null;

    // The user may have closed live mode while the call was opening.
    if (this.isClosed()) {
      if (callUrl) {
        // Disconnecting the last peer connection also ends a call, but delete it explicitly.
        await this.hangUp(callUrl, clientSecret);
      }
      return;
    }

    if (res.status !== 201) {
      let detail = `HTTP ${res.status}`;
      try {
        const err = (await res.json()) as { error?: { message?: string } };
        if (err.error?.message) detail = err.error.message;
      } catch {
        // keep status
      }
      if (this.isClosed()) return;
      this.endSession(detail, true);
      return;
    }

    this.callUrl = callUrl;
    const answerSdp = await res.text();
    if (this.isClosed()) return;
    await pc.setRemoteDescription({ type: "answer", sdp: answerSdp });
    if (this.isClosed()) return;
    await this.trickleIce();
  }

  private isClosed(): boolean {
    return this.closed;
  }

  private async hangUp(callUrl: string, clientSecret: string): Promise<void> {
    try {
      await fetch(callUrl, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${clientSecret}` },
      });
    } catch {
      // Ignore hangup network errors
    }
  }

  private endSession(message: string, error: boolean): void {
    if (this.isClosed()) return;
    void this.disconnect();
    if (error) this.callbacks.onError(message);
    this.callbacks.onStatus(error ? "error" : "closed", message);
    this.callbacks.onEnded?.();
  }

  private async trickleIce(): Promise<void> {
    if (!this.callUrl || !this.clientSecret || !this.pc) return;
    if (this.pendingCandidates.length === 0) return;

    const batch = this.pendingCandidates.splice(0);
    const body = buildTrickleIceSdpFragment(batch, (mid) => {
      const kind = this.pc
        ?.getTransceivers()
        .find((t) => t.mid === mid)?.receiver.track.kind;
      return kind === "video" ? "video" : "audio";
    });
    if (!body) return;

    try {
      await fetch(this.callUrl, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${this.clientSecret}`,
          "Content-Type": "application/trickle-ice-sdpfrag",
        },
        body,
      });
    } catch {
      // Non-fatal trickle error
    }
  }

  private handleServerEvent(evt: Record<string, unknown>): void {
    const type = String(evt.type ?? "");
    switch (type) {
      case "session.created":
        this.callbacks.onStatus("waiting", "Session created, entering Sign-Speak waiting room…");
        break;
      case "session.waiting":
        this.callbacks.onStatus(
          "waiting",
          "Waiting for real-time worker slot…",
          typeof evt.queue_position === "number" ? evt.queue_position : null
        );
        break;
      case "session.admitted":
        this.callbacks.onStatus("admitted", "Live Sign-Speak WebRTC session admitted");
        break;
      case "slr.transcript.delta":
        this.callbacks.onSlrDelta({
          item_id: String(evt.item_id ?? "live"),
          model: (evt.model as SignSpeakRecognitionModel) || "iris.5.glimpse",
          text: String(evt.text ?? ""),
          segments: Array.isArray(evt.segments)
            ? (evt.segments as SlrTranscriptSegment[])
            : [],
        });
        break;
      case "slr.transcript.done":
        this.callbacks.onSlrDone({
          item_id: String(evt.item_id ?? "live"),
          model: (evt.model as SignSpeakRecognitionModel) || "iris.5.glance",
          text: String(evt.text ?? ""),
          confidence:
            typeof evt.confidence === "number" ? evt.confidence : null,
          segments: Array.isArray(evt.segments)
            ? (evt.segments as SlrTranscriptSegment[])
            : [],
        });
        break;
      case "asr.transcript.delta":
        this.callbacks.onAsrDelta?.({
          item_id: String(evt.item_id ?? "asr"),
          text: String(evt.text ?? ""),
        });
        break;
      case "asr.transcript.done":
        this.callbacks.onAsrDone?.({
          item_id: String(evt.item_id ?? "asr"),
          text: String(evt.text ?? ""),
        });
        break;
      case "usage.update": {
        const usage = evt.usage as { input_seconds?: number } | undefined;
        if (typeof usage?.input_seconds === "number") {
          this.callbacks.onUsageUpdate?.(usage.input_seconds);
        }
        break;
      }
      case "error": {
        const err = evt.error as { message?: string; fatal?: boolean } | undefined;
        const msg = err?.message || "Real-time session error";
        if (err?.fatal) {
          this.endSession(msg, true);
        } else {
          this.callbacks.onError(msg);
        }
        break;
      }
      case "session.ended":
        this.endSession("Live session ended.", false);
        break;
    }
  }

  sendEvent(event: Record<string, unknown>): boolean {
    if (!this.eventsChannel || this.eventsChannel.readyState !== "open") {
      return false;
    }
    this.eventsChannel.send(
      JSON.stringify({
        event_id: crypto.randomUUID(),
        ...event,
      })
    );
    return true;
  }

  startSigning(prerollFrames = 10): boolean {
    return this.sendEvent({ type: "slr.start", preroll_frames: prerollFrames });
  }

  stopSigning(): boolean {
    return this.sendEvent({ type: "slr.stop" });
  }

  renderAvatarPrompt(text: string): boolean {
    return this.sendEvent({ type: "slg.render", text });
  }

  async disconnect(): Promise<void> {
    if (this.isClosed()) return;
    this.closed = true;
    if (this.disconnectTimer !== null) {
      clearTimeout(this.disconnectTimer);
      this.disconnectTimer = null;
    }
    const callUrl = this.callUrl;
    const clientSecret = this.clientSecret;

    // Release the camera and microphone immediately, before waiting for the server.
    this.localStream?.getTracks().forEach((t) => t.stop());
    if (this.eventsChannel) {
      this.eventsChannel.onmessage = null;
      this.eventsChannel.close();
    }
    if (this.pc) {
      this.pc.onconnectionstatechange = null;
      this.pc.ontrack = null;
      this.pc.onicecandidate = null;
      this.pc.close();
    }
    this.eventsChannel = null;
    this.pc = null;
    this.localStream = null;
    this.callUrl = null;
    this.clientSecret = null;
    this.pendingCandidates = [];
    this.callbacks.onStatus("closed", "Session ended");

    if (callUrl && clientSecret) {
      await this.hangUp(callUrl, clientSecret);
    }
  }
}

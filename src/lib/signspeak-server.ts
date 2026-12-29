import type {
  RealtimeClientSecretResponse,
  SignSpeakRecognitionModel,
  SignSpeakVoice,
  VenueId,
} from "./types";
import { getVenuePack } from "./venues";

const DEFAULT_API_BASE = "https://api.sign-speak.com/v1";

export function getApiBase(): string {
  return (process.env.SIGN_SPEAK_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, "");
}

export function getApiKey(): string | null {
  const key = process.env.SIGN_SPEAK_API_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

export function isLiveConfigured(): boolean {
  return getApiKey() !== null;
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const key = getApiKey();
  if (!key) {
    throw new SignSpeakConfigError(
      "SIGN_SPEAK_API_KEY is not set on the server. Running in Sample Replay mode."
    );
  }
  return {
    Authorization: `Bearer ${key}`,
    ...extra,
  };
}

export class SignSpeakConfigError extends Error {
  readonly status = 503;
  readonly code = "sign_speak_key_missing";
  constructor(message: string) {
    super(message);
    this.name = "SignSpeakConfigError";
  }
}

export class SignSpeakApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;
  constructor(status: number, code: string, message: string, requestId: string | null) {
    super(message);
    this.name = "SignSpeakApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

/** Plain-language message for the kiosk, keyed by Sign-Speak's stable error code. */
export function friendlySignSpeakMessage(status: number, code: string, upstream: string): string {
  switch (code) {
    case "insufficient_credits":
      return "The Sign-Speak account has no API credits left, so live Sign-Speak features are unavailable right now. The 1-click sample scenarios still work.";
    case "account_suspended":
      return "The Sign-Speak account is suspended, so live Sign-Speak features are unavailable. The 1-click sample scenarios still work.";
    case "missing_api_key":
    case "invalid_api_key":
      return "Sign-Speak rejected the server's API key. Check SIGN_SPEAK_API_KEY. The 1-click sample scenarios still work.";
    case "quota_exceeded":
      return "The Sign-Speak usage quota is used up, so live Sign-Speak features are unavailable right now. The 1-click sample scenarios still work.";
    case "rate_limited":
      return "Sign-Speak is receiving too many requests. Please wait a moment and try again.";
    case "overloaded":
      return "Sign-Speak has no capacity right now. Please try again shortly.";
    default:
      if (status >= 500) return "Sign-Speak had a server error. Please try again shortly.";
      return upstream;
  }
}

async function parseError(res: Response): Promise<SignSpeakApiError> {
  const requestId = res.headers.get("request-id");
  try {
    const data = (await res.json()) as {
      error?: { code?: string; message?: string };
      request_id?: string;
    };
    const code = data.error?.code || `http_${res.status}`;
    return new SignSpeakApiError(
      res.status,
      code,
      friendlySignSpeakMessage(res.status, code, data.error?.message || res.statusText),
      data.request_id || requestId
    );
  } catch {
    return new SignSpeakApiError(
      res.status,
      `http_${res.status}`,
      res.statusText || "Sign-Speak API error",
      requestId
    );
  }
}

export interface MintSecretOptions {
  venueId: VenueId;
  slrModel?: SignSpeakRecognitionModel;
  includeInterimGlimpse?: boolean;
  includeAsr?: boolean;
  includeSlg?: boolean;
  continuous?: boolean;
  signActivityDetection?: boolean;
  expiresAfterSeconds?: number;
}

export function buildRealtimeSessionPayload(options: MintSecretOptions) {
  const venue = getVenuePack(options.venueId);
  const slrModel: SignSpeakRecognitionModel = options.slrModel ?? "iris.5.glimpse";
  const modalities: Array<"slr" | "asr" | "slg"> = ["slr"];
  if (options.includeAsr !== false) modalities.push("asr");
  if (options.includeSlg !== false) modalities.push("slg");

  // Per docs.sign-speak.com: continuous & sign_activity_detection require iris.5.glance or higher as final model.
  const effectiveFinalModel: SignSpeakRecognitionModel =
    (options.continuous || options.signActivityDetection) &&
    slrModel === "iris.5.glimpse"
      ? "iris.5.glance"
      : slrModel;

  const slrConfig: Record<string, unknown> = {
    model: effectiveFinalModel,
    fps: 15,
  };

  if (options.includeInterimGlimpse !== false) {
    slrConfig.interim = {
      model: "iris.5.glimpse",
      rate_hz: 2,
    };
  }

  if (options.continuous) {
    slrConfig.continuous = true;
    slrConfig.eagerness = "balanced";
  }

  if (options.signActivityDetection) {
    slrConfig.sign_activity_detection = {
      enabled: true,
      autotrigger: true,
    };
  }

  const session: Record<string, unknown> = {
    modalities,
    slr: slrConfig,
    metadata: {
      kiosk: true,
      venue: venue.id,
      app: "desksign",
    },
  };

  if (modalities.includes("asr")) {
    session.asr = {
      model: "asr.1",
      hint: venue.hintString,
    };
  }

  if (modalities.includes("slg")) {
    session.slg = {
      avatar: "default-female",
      size: "480p",
      discourse_management: true,
      quality: "fast",
    };
  }

  const betaFeatures: string[] = [];
  if (options.continuous) betaFeatures.push("slr-continuous");
  if (options.signActivityDetection) betaFeatures.push("sign-activity-detection");

  return {
    body: {
      expires_after_seconds: options.expiresAfterSeconds ?? 60,
      session,
    },
    betaHeader: betaFeatures.length > 0 ? betaFeatures.join(", ") : null,
  };
}

export async function mintRealtimeClientSecret(
  options: MintSecretOptions,
  fetchImpl: typeof fetch = fetch
): Promise<RealtimeClientSecretResponse> {
  const { body, betaHeader } = buildRealtimeSessionPayload(options);
  const headers = authHeaders({
    "Content-Type": "application/json",
    ...(betaHeader ? { "Sign-Speak-Beta": betaHeader } : {}),
  });

  const res = await fetchImpl(`${getApiBase()}/realtime/client_secrets`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) throw await parseError(res);
  return (await res.json()) as RealtimeClientSecretResponse;
}

export async function uploadSignVideoFile(
  file: Blob,
  filename: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ id: string; status: string }> {
  // Per Sign-Speak /v1/files docs: "Send the purpose part before the file part;
  // a request with file first gets 400 before any bytes are stored."
  const form = new FormData();
  form.append("purpose", "input");
  form.append("file", file, filename);

  const res = await fetchImpl(`${getApiBase()}/files`, {
    method: "POST",
    headers: authHeaders(),
    body: form,
  });

  if (!res.ok) throw await parseError(res);
  let uploaded = (await res.json()) as { id: string; status: string };
  // Uploads come back as "processing" while Sign-Speak checks the media; a
  // translation that references a file that isn't "ready" gets 409 file_not_ready.
  const deadline = Date.now() + 30_000;
  while (uploaded.status === "processing" && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1000));
    const poll = await fetchImpl(`${getApiBase()}/files/${encodeURIComponent(uploaded.id)}`, {
      method: "GET",
      headers: authHeaders(),
    });
    if (!poll.ok) throw await parseError(poll);
    uploaded = (await poll.json()) as { id: string; status: string };
  }
  return uploaded;
}

export async function createSignTranslation(
  options: {
    venueId: VenueId;
    model?: SignSpeakRecognitionModel;
    input: { url: string } | { file_id: string };
    customHint?: string;
  },
  fetchImpl: typeof fetch = fetch
): Promise<Record<string, unknown>> {
  const venue = getVenuePack(options.venueId);
  const payload = {
    model: options.model ?? "iris.5.glance",
    input: options.input,
    hint: options.customHint?.trim() || venue.hintString,
    response_format: "json",
    metadata: {
      app: "desksign",
      venue: venue.id,
    },
  };

  const res = await fetchImpl(`${getApiBase()}/sign/translations`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });

  if (!res.ok) throw await parseError(res);
  return (await res.json()) as Record<string, unknown>;
}

export async function getSignTranslation(
  id: string,
  fetchImpl: typeof fetch = fetch
): Promise<Record<string, unknown>> {
  const res = await fetchImpl(`${getApiBase()}/sign/translations/${encodeURIComponent(id)}`, {
    method: "GET",
    headers: authHeaders(),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as Record<string, unknown>;
}

// In-memory pre-cached staff ASL prompt generations keyed by venue:promptId:avatar:text.
// Only the generation ID is cached. Sign-Speak output URLs are short-lived signed URLs,
// so a fresh one is fetched with GET /v1/sign/generations/{id} on every cache hit.
interface CachedGeneration {
  id: string;
  status: string;
  createdAt: number;
}

const promptGenerationCache = new Map<string, CachedGeneration>();

export function getCachedPromptCount(): number {
  return promptGenerationCache.size;
}

export function clearPromptCache(): void {
  promptGenerationCache.clear();
}

function isFailedStatus(status: unknown): boolean {
  return status === "failed" || status === "canceled" || status === "cancelled";
}

export async function createOrGetSignGeneration(
  options: {
    venueId: VenueId;
    promptId?: string;
    text: string;
    avatar?: string;
    size?: "720p";
  },
  fetchImpl: typeof fetch = fetch
): Promise<{ cached: boolean; generation: Record<string, unknown> }> {
  const avatar = options.avatar || "default-female";
  const cacheKey = options.promptId
    ? `${options.venueId}:${options.promptId}:${avatar}:${options.text}`
    : null;

  if (cacheKey && promptGenerationCache.has(cacheKey)) {
    const hit = promptGenerationCache.get(cacheKey)!;
    let latest: Record<string, unknown> | null = null;
    try {
      latest = await getSignGeneration(hit.id, fetchImpl);
    } catch (err) {
      // Job vanished upstream: drop it and regenerate below.
      if (err instanceof SignSpeakApiError && err.status === 404) {
        promptGenerationCache.delete(cacheKey);
      } else {
        throw err;
      }
    }
    if (latest) {
      const status = String(latest.status ?? hit.status);
      if (isFailedStatus(status)) {
        // A failed job must not fail forever on retry: forget it and start a new one.
        promptGenerationCache.delete(cacheKey);
      } else {
        promptGenerationCache.set(cacheKey, {
          id: String(latest.id ?? hit.id),
          status,
          createdAt: hit.createdAt,
        });
        return { cached: true, generation: latest };
      }
    }
  }

  const res = await fetchImpl(`${getApiBase()}/sign/generations`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      model: "slg.3.md",
      input: { text: options.text },
      avatar,
      // POST /v1/sign/generations only accepts 720p today ("`slg.3.md` supports size 720p.").
      size: "720p",
      metadata: {
        app: "desksign",
        venue: options.venueId,
        prompt_id: options.promptId ?? "custom",
      },
    }),
  });

  if (!res.ok) throw await parseError(res);
  const data = (await res.json()) as Record<string, unknown>;
  if (cacheKey && typeof data.id === "string" && !isFailedStatus(data.status)) {
    promptGenerationCache.set(cacheKey, {
      id: data.id,
      status: String(data.status ?? "queued"),
      createdAt: Date.now(),
    });
  }
  return { cached: false, generation: data };
}

export async function getSignGeneration(
  id: string,
  fetchImpl: typeof fetch = fetch
): Promise<Record<string, unknown>> {
  const res = await fetchImpl(`${getApiBase()}/sign/generations/${encodeURIComponent(id)}`, {
    method: "GET",
    headers: authHeaders(),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as Record<string, unknown>;
}

export async function synthesizeSpeech(
  options: {
    input: string;
    voice?: SignSpeakVoice;
  },
  fetchImpl: typeof fetch = fetch
): Promise<ArrayBuffer> {
  const res = await fetchImpl(`${getApiBase()}/audio/speech`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      input: options.input,
      voice: options.voice ?? "default-female",
      language: "en",
    }),
  });
  if (!res.ok) throw await parseError(res);
  return await res.arrayBuffer();
}

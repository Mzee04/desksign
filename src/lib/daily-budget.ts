// Shared by the paid routes within one server instance.
// Serverless instances do not share memory; this is not an account-wide limit.
const DEFAULT_DAILY_LIMIT = 300;

export class DailyBudgetError extends Error {
  readonly status = 429;
  readonly code = "daily_limit_reached";
  readonly retryAfterSec: number;
  constructor(retryAfterSec: number) {
    super(
      "DeskSign has reached its daily limit for live Sign-Speak use. Sample scenarios, captions and the browser voice are still available."
    );
    this.name = "DailyBudgetError";
    this.retryAfterSec = retryAfterSec;
  }
}

interface BudgetState {
  day: string;
  used: number;
  speech: Map<string, ArrayBuffer>;
  speechBytes: number;
}

const globalStore = globalThis as typeof globalThis & {
  __desksignBudget?: BudgetState;
};
const state: BudgetState = (globalStore.__desksignBudget ??= {
  day: "",
  used: 0,
  speech: new Map(),
  speechBytes: 0,
});

export function dailyLimit(): number {
  const raw = process.env.DESKSIGN_DAILY_REQUEST_LIMIT?.trim();
  if (raw && /^\d+$/.test(raw)) {
    const value = Number(raw);
    if (Number.isSafeInteger(value)) return value;
  }
  return DEFAULT_DAILY_LIMIT;
}

/** Reserve one paid request before sending it upstream. Resets at 00:00 UTC. */
export function consumeDailyBudget(now = Date.now()): void {
  const day = new Date(now).toISOString().slice(0, 10);
  if (state.day !== day) {
    state.day = day;
    state.used = 0;
  }
  if (state.used >= dailyLimit()) {
    const nextDay = Date.parse(day + "T00:00:00.000Z") + 86_400_000;
    throw new DailyBudgetError(Math.max(1, Math.ceil((nextDay - now) / 1000)));
  }
  state.used += 1;
}

export async function parseJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    if (body !== null && typeof body === "object" && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
  } catch {
    // Invalid or empty JSON.
  }
  return null;
}

export function invalidBodyResponse() {
  return Response.json(
    { error: { code: "invalid_body", message: "Request body must be a JSON object." } },
    { status: 400 }
  );
}

export function dailyBudgetResponse(err: DailyBudgetError) {
  return Response.json(
    { error: { code: err.code, message: err.message } },
    { status: err.status, headers: { "Retry-After": String(err.retryAfterSec) } }
  );
}

const MAX_SPEECH_ENTRIES = 50;
const MAX_SPEECH_BYTES = 8 * 1024 * 1024;

export function getCachedSpeech(key: string): ArrayBuffer | undefined {
  return state.speech.get(key);
}

export function cacheSpeech(key: string, audio: ArrayBuffer): void {
  if (audio.byteLength > MAX_SPEECH_BYTES || state.speech.has(key)) return;
  while (
    state.speech.size >= MAX_SPEECH_ENTRIES ||
    state.speechBytes + audio.byteLength > MAX_SPEECH_BYTES
  ) {
    const oldest = state.speech.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    state.speechBytes -= state.speech.get(oldest)!.byteLength;
    state.speech.delete(oldest);
  }
  state.speech.set(key, audio);
  state.speechBytes += audio.byteLength;
}

export function resetDailyBudget(): void {
  state.day = "";
  state.used = 0;
  state.speech.clear();
  state.speechBytes = 0;
}

import type { StaffPrompt, VenueId } from "./types";
import { VENUE_LIST } from "./venues";

export type PromptFieldValues = Record<string, string>;

/** Max length for a staff-typed custom reply sent to the avatar. */
export const MAX_CUSTOM_REPLY_CHARS = 400;
/** Max length for one fill-in detail (room number, gate, time, ...). */
export const MAX_FIELD_CHARS = 40;

const FIELD_ALLOWED = /^[\p{L}\p{N} .,'’&:/#()+\-]*$/u;

export function findStaffPrompt(
  venueId: string,
  promptId: string
): { venueId: VenueId; prompt: StaffPrompt } | null {
  for (const venue of VENUE_LIST) {
    if (venue.id !== venueId) continue;
    const prompt = venue.prompts.find((p) => p.id === promptId);
    if (prompt) return { venueId: venue.id, prompt };
  }
  return null;
}

function cleanFieldValue(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed || trimmed.length > MAX_FIELD_CHARS) return null;
  if (!FIELD_ALLOWED.test(trimmed)) return null;
  return trimmed;
}

/**
 * Fill a prompt template with staff-provided details. Unknown keys are ignored,
 * invalid or missing values fall back to the prompt's default, so the result is
 * always the venue's own wording with only the small details changed.
 */
export function fillPromptTemplate(
  prompt: StaffPrompt,
  values?: PromptFieldValues | null
): string {
  if (!prompt.fields || prompt.fields.length === 0) return prompt.englishText;
  let text = prompt.englishText;
  for (const field of prompt.fields) {
    const supplied = values ? cleanFieldValue(values[field.key]) : null;
    text = text.split(`{${field.key}}`).join(supplied ?? field.defaultValue);
  }
  return text;
}

export function defaultPromptText(prompt: StaffPrompt): string {
  return fillPromptTemplate(prompt, null);
}

export function defaultFieldValues(prompt: StaffPrompt): PromptFieldValues {
  const out: PromptFieldValues = {};
  for (const f of prompt.fields ?? []) out[f.key] = f.defaultValue;
  return out;
}

export type ResolvedGenerationText =
  | { ok: true; text: string; promptId: string | null; knownPrompt: boolean }
  | { ok: false; code: string; message: string };

/**
 * Decide what text the signing avatar will be generated for.
 *
 * - Known staff prompt IDs: the text is ALWAYS rebuilt on the server from the
 *   venue's prompt (plus validated fill-in details). Any client-sent `text` is
 *   ignored, so a caller cannot poison the prompt cache with different wording
 *   (e.g. "You have no allergies on file." under the allergy-flag prompt ID).
 * - Custom replies (no promptId, or an id starting with "custom_"): staff-typed
 *   text is used, length-limited, and never cached under a prompt ID.
 */
export function resolveGenerationText(input: {
  venueId?: string;
  promptId?: string;
  text?: string;
  fields?: PromptFieldValues | null;
}): ResolvedGenerationText {
  const venueId = input.venueId ?? "airport";
  const promptId = typeof input.promptId === "string" ? input.promptId.trim() : "";

  if (promptId && !promptId.startsWith("custom_")) {
    const found = findStaffPrompt(venueId, promptId);
    if (!found) {
      return {
        ok: false,
        code: "unknown_prompt",
        message: "Unknown staff prompt for this venue.",
      };
    }
    return {
      ok: true,
      text: fillPromptTemplate(found.prompt, input.fields ?? null),
      promptId,
      knownPrompt: true,
    };
  }

  const text = typeof input.text === "string" ? input.text.trim() : "";
  if (!text) {
    return { ok: false, code: "missing_text", message: "Reply 'text' is required." };
  }
  if (text.length > MAX_CUSTOM_REPLY_CHARS) {
    return {
      ok: false,
      code: "text_too_long",
      message: `Custom replies are limited to ${MAX_CUSTOM_REPLY_CHARS} characters.`,
    };
  }
  return { ok: true, text, promptId: null, knownPrompt: false };
}

import {
  DailyBudgetError,
  dailyBudgetResponse,
  invalidBodyResponse,
  parseJsonObject,
} from "@/lib/daily-budget";
import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  createOrGetSignGeneration,
  SignSpeakApiError,
  SignSpeakConfigError,
} from "@/lib/signspeak-server";
import type { VenueId } from "@/lib/types";
import { resolveGenerationText, type PromptFieldValues } from "@/lib/staff-prompts";

export async function POST(request: Request) {
  const limited = enforceRateLimit(request, "generations");
  if (limited) return limited;
  try {
    const parsedBody = await parseJsonObject(request);
    if (!parsedBody) return invalidBodyResponse();
    const body = parsedBody as {
      venueId?: VenueId;
      promptId?: string;
      text?: string;
      avatar?: string;
      size?: "720p";
      fields?: PromptFieldValues;
    };

    // Known prompt IDs: text is looked up server-side; client-sent text is ignored.
    const resolved = resolveGenerationText({
      venueId: body.venueId ?? "airport",
      promptId: body.promptId,
      text: body.text,
      fields: body.fields,
    });
    if (!resolved.ok) {
      return NextResponse.json(
        { error: { code: resolved.code, message: resolved.message } },
        { status: resolved.ok ? 200 : resolved.code === "unknown_prompt" ? 404 : 400 }
      );
    }
    const text = resolved.text;

    const result = await createOrGetSignGeneration({
      venueId: body.venueId ?? "airport",
      promptId: resolved.promptId ?? undefined,
      text,
      avatar: body.avatar,
      size: body.size,
    });
    return NextResponse.json({ ...result, text }, { status: result.cached ? 200 : 202 });
  } catch (err) {
    if (err instanceof DailyBudgetError) {
      return dailyBudgetResponse(err);
    }
    if (err instanceof SignSpeakConfigError) {
      return NextResponse.json(
        { error: { code: err.code, message: err.message } },
        { status: err.status }
      );
    }
    if (err instanceof SignSpeakApiError) {
      return NextResponse.json(
        { error: { code: err.code, message: err.message, requestId: err.requestId } },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: { code: "internal_error", message: "Failed to generate signing avatar video" } },
      { status: 500 }
    );
  }
}

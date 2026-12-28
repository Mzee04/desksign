import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  createOrGetSignGeneration,
  SignSpeakApiError,
  SignSpeakConfigError,
} from "@/lib/signspeak-server";
import type { VenueId } from "@/lib/types";

export async function POST(request: Request) {
  const limited = enforceRateLimit(request, "generations");
  if (limited) return limited;
  try {
    const body = (await request.json().catch(() => ({}))) as {
      venueId?: VenueId;
      promptId?: string;
      text?: string;
      avatar?: string;
      size?: "720p";
    };

    const text = body.text?.trim();
    if (!text) {
      return NextResponse.json(
        { error: { code: "missing_text", message: "Prompt 'text' is required." } },
        { status: 400 }
      );
    }

    const result = await createOrGetSignGeneration({
      venueId: body.venueId ?? "airport",
      promptId: body.promptId,
      text,
      avatar: body.avatar,
      size: body.size,
    });
    return NextResponse.json(result, { status: result.cached ? 200 : 202 });
  } catch (err) {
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

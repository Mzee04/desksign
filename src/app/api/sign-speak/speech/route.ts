import {
  DailyBudgetError,
  dailyBudgetResponse,
  invalidBodyResponse,
  parseJsonObject,
} from "@/lib/daily-budget";
import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  SignSpeakApiError,
  SignSpeakConfigError,
  synthesizeSpeech,
} from "@/lib/signspeak-server";
import type { SignSpeakVoice } from "@/lib/types";

export async function POST(request: Request) {
  const limited = enforceRateLimit(request, "speech");
  if (limited) return limited;
  try {
    const parsedBody = await parseJsonObject(request);
    if (!parsedBody) return invalidBodyResponse();
    const body = parsedBody as {
      input?: string;
      voice?: SignSpeakVoice;
    };

    const input = body.input?.trim();
    if (!input) {
      return NextResponse.json(
        { error: { code: "missing_input", message: "'input' text is required." } },
        { status: 400 }
      );
    }
    if (input.length > 4096) {
      return NextResponse.json(
        { error: { code: "input_too_long", message: "Maximum speech input is 4,096 characters." } },
        { status: 400 }
      );
    }

    const audioBuffer = await synthesizeSpeech({
      input,
      voice: body.voice === "default-male" ? "default-male" : "default-female",
    });

    return new NextResponse(audioBuffer, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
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
      { error: { code: "internal_error", message: "Failed to synthesize speech" } },
      { status: 500 }
    );
  }
}

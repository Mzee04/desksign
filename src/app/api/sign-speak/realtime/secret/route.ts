import {
  DailyBudgetError,
  dailyBudgetResponse,
  invalidBodyResponse,
  parseJsonObject,
} from "@/lib/daily-budget";
import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  mintRealtimeClientSecret,
  SignSpeakApiError,
  SignSpeakConfigError,
} from "@/lib/signspeak-server";
import type { SignSpeakRecognitionModel, VenueId } from "@/lib/types";

const ALLOWED_MODELS: SignSpeakRecognitionModel[] = [
  "iris.5.glimpse",
  "iris.5.glance",
  "iris.5.view",
  "iris.5.gaze",
];

export async function POST(request: Request) {
  const limited = enforceRateLimit(request, "secret");
  if (limited) return limited;
  try {
    const parsedBody = await parseJsonObject(request);
    if (!parsedBody) return invalidBodyResponse();
    const body = parsedBody as {
      venueId?: VenueId;
      slrModel?: SignSpeakRecognitionModel;
      includeInterimGlimpse?: boolean;
      includeAsr?: boolean;
      includeSlg?: boolean;
      continuous?: boolean;
      signActivityDetection?: boolean;
    };

    const slrModel =
      body.slrModel && ALLOWED_MODELS.includes(body.slrModel)
        ? body.slrModel
        : "iris.5.glimpse";

    const secret = await mintRealtimeClientSecret({
      venueId: body.venueId ?? "airport",
      slrModel,
      includeInterimGlimpse: body.includeInterimGlimpse ?? true,
      includeAsr: body.includeAsr ?? true,
      includeSlg: body.includeSlg ?? true,
      continuous: body.continuous ?? false,
      signActivityDetection: body.signActivityDetection ?? false,
    });

    return NextResponse.json(secret, { status: 201 });
  } catch (err) {
    if (err instanceof DailyBudgetError) {
      return dailyBudgetResponse(err);
    }
    if (err instanceof SignSpeakConfigError) {
      return NextResponse.json(
        {
          error: {
            code: err.code,
            message: err.message,
            setupUrl: "https://www.sign-speak.com/hackathon",
          },
        },
        { status: err.status }
      );
    }
    if (err instanceof SignSpeakApiError) {
      return NextResponse.json(
        {
          error: {
            code: err.code,
            message: err.message,
            requestId: err.requestId,
          },
        },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: { code: "internal_error", message: "Failed to mint real-time client secret" } },
      { status: 500 }
    );
  }
}

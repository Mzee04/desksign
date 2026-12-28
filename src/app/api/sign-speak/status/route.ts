import { NextResponse } from "next/server";
import {
  getApiBase,
  getCachedPromptCount,
  isLiveConfigured,
} from "@/lib/signspeak-server";
import type { SignSpeakStatusResponse } from "@/lib/types";

export async function GET() {
  const liveConfigured = isLiveConfigured();
  const payload: SignSpeakStatusResponse = {
    liveConfigured,
    mode: liveConfigured ? "live" : "sample-replay",
    apiBase: getApiBase(),
    recommendedModels: {
      fastestInterim: "iris.5.glimpse",
      balancedFinal: "iris.5.glance",
      avatarGeneration: "slg.3.md",
      speechRecognition: "asr.1",
    },
    cachedPromptCount: getCachedPromptCount(),
  };
  return NextResponse.json(payload);
}

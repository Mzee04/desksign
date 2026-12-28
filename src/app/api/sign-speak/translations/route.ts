import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  createSignTranslation,
  SignSpeakApiError,
  SignSpeakConfigError,
  uploadSignVideoFile,
} from "@/lib/signspeak-server";
import type { SignSpeakRecognitionModel, VenueId } from "@/lib/types";

export async function POST(request: Request) {
  const limited = enforceRateLimit(request, "translations");
  if (limited) return limited;
  try {
    const contentType = request.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      const venueId = (String(form.get("venueId") || "airport") as VenueId);
      const model = (String(form.get("model") || "iris.5.glance") as SignSpeakRecognitionModel);
      const customHint = form.get("hint") ? String(form.get("hint")) : undefined;

      if (!(file instanceof Blob)) {
        return NextResponse.json(
          { error: { code: "missing_file", message: "Expected a video file in form field 'file'." } },
          { status: 400 }
        );
      }

      const filename = "name" in file && typeof file.name === "string" ? file.name : "kiosk-clip.webm";
      const uploaded = await uploadSignVideoFile(file, filename);
      const translation = await createSignTranslation({
        venueId,
        model,
        input: { file_id: uploaded.id },
        customHint,
      });
      return NextResponse.json(translation, { status: 202 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      venueId?: VenueId;
      model?: SignSpeakRecognitionModel;
      url?: string;
      fileId?: string;
      hint?: string;
    };

    if (body.url !== undefined) {
      let parsed: URL | null = null;
      try {
        parsed = new URL(String(body.url));
      } catch {
        parsed = null;
      }
      if (!parsed || parsed.protocol !== "https:" || String(body.url).length > 2048) {
        return NextResponse.json(
          { error: { code: "invalid_url", message: "'url' must be an https link of at most 2,048 characters." } },
          { status: 400 }
        );
      }
    }

    const input = body.fileId
      ? { file_id: body.fileId }
      : body.url
        ? { url: body.url }
        : null;

    if (!input) {
      return NextResponse.json(
        { error: { code: "missing_input", message: "Provide either 'url', 'fileId', or multipart 'file'." } },
        { status: 400 }
      );
    }

    const translation = await createSignTranslation({
      venueId: body.venueId ?? "airport",
      model: body.model ?? "iris.5.glance",
      input,
      customHint: body.hint,
    });
    return NextResponse.json(translation, { status: 202 });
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
      { error: { code: "internal_error", message: "Failed to create sign translation" } },
      { status: 500 }
    );
  }
}

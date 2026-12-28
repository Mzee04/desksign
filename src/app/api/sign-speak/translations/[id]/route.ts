import { NextResponse } from "next/server";
import {
  getSignTranslation,
  SignSpeakApiError,
  SignSpeakConfigError,
} from "@/lib/signspeak-server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
      return NextResponse.json(
        { error: { code: "invalid_id", message: "Invalid resource id." } },
        { status: 400 }
      );
    }
    const data = await getSignTranslation(id);
    return NextResponse.json(data);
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
      { error: { code: "internal_error", message: "Failed to fetch sign translation" } },
      { status: 500 }
    );
  }
}

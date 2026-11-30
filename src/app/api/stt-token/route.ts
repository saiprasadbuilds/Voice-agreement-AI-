import { NextResponse } from "next/server";
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "ELEVENLABS_API_KEY is not configured" },
      { status: 500 }
    );
  }

  try {
    const client = new ElevenLabsClient({ apiKey });
    const response = await client.tokens.singleUse.create("realtime_scribe", {
      maxSessionDurationSeconds: 600,
    });

    return NextResponse.json({ token: response.token });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create STT token";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

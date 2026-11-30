import { NextRequest, NextResponse } from "next/server";
import type { RentalAgreementFields, RentalSubCategory } from "@/lib/agreement";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "OPENAI_API_KEY is not configured" },
      { status: 500 }
    );
  }

  try {
    const body = (await req.json()) as {
      fields: RentalAgreementFields;
      subCategory: RentalSubCategory;
      transcript: Array<{ role: string; content: string }>;
    };

    const model = process.env.OPENAI_MODEL || "gpt-5.6-luna";

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: `You are a legal document data normalizer for an Indian Rental Agreement.
Given the collected fields and full conversation transcript:
1. Ensure every detail mentioned in the transcript is accurately reflected in the JSON fields (clean spelling, proper capitalization of names/cities, DD-MM-YYYY for startDate/endDate, e.g. "30th Day of NOVEMBER, 2026" for executionDate).
2. If startDate and durationMonths are known but endDate is empty, calculate endDate accurately (1 day prior after N months).
3. Ensure "subCategory" is accurately "residential" or "commercial" based on the transcript, and ensure "propertyType" and "usePurpose" match it cleanly.
4. Polish any custom requests into clear legal bullet strings in "specialClauses".
Return JSON: { "subCategory": "residential" | "commercial", "fields": RentalAgreementFields }`,
          },
          {
            role: "user",
            content: JSON.stringify({
              subCategory: body.subCategory,
              fields: body.fields,
              transcript: body.transcript,
            }),
          },
        ],
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      return NextResponse.json(
        { error: data?.error?.message || "OpenAI generate-doc error" },
        { status: response.status }
      );
    }

    const parsed = JSON.parse(data.choices[0].message.content) as {
      subCategory?: RentalSubCategory;
      fields?: Partial<RentalAgreementFields>;
    };

    return NextResponse.json({
      subCategory: parsed.subCategory || body.subCategory,
      fields: { ...body.fields, ...(parsed.fields || {}) },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to finalize document";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

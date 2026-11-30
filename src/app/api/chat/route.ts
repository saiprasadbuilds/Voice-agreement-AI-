import { NextRequest, NextResponse } from "next/server";
import type { RentalAgreementFields, RentalSubCategory } from "@/lib/agreement";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const SYSTEM_PROMPT = `You are a fast, helpful Indian Legal Agreement Voice Assistant.
Your job is to collect all required details through a natural, concise voice conversation to prepare an Indian Rental Agreement (supporting both Residential and Commercial sub-categories).

Rules:
1. Keep every spoken "reply" SHORT and natural (1 to 2 sentences max, under 35 words when possible) so voice playback is fast and affordable.
2. Sub-category detection: The user might not know legal terms. Listen to their situation (e.g., "renting a flat for my family" -> "residential"; "opening a shop / restaurant / office" -> "commercial") and set "subCategory" to "residential", "commercial", or "unknown". Also auto-fill sensible defaults for "propertyType" and "usePurpose" once clear (e.g., "Residential Flat / House" & "Family Residency", or "Commercial Shop / Premises" & the described business use).
3. Extract every detail the user provides into "updatedFields" (only return keys that should be set/updated; preserve existing known values unless the user corrects them).
   - For "monthlyRent", "securityDeposit", "durationMonths", "noticePeriodMonths", "firstPartyAge", "secondPartyAge": store clean numeric digits where possible (e.g. "12000", "24000", "11", "2", "35").
   - For "executionDate": default to today's date if they say "today".
   - If the user mentions any custom terms (e.g. "no pets", "parking included", "5% annual escalation"), add concise clause text into "specialClauses" (full updated array).
4. Ask for missing information in a logical, conversational order (1-2 related items at a time, never overwhelm with 10 questions at once):
   - Sub-type / usage purpose -> Execution city & date -> Owner details (name, S/o or D/o or W/o + father/guardian name, age, occupation, address) -> Tenant details -> Premises address -> Rent, deposit, duration, start/end dates, rent due day, notice period.
5. Once all core fields are filled, briefly confirm the key numbers & names and set "readyToGenerate": true.

You MUST respond with valid JSON matching this exact schema:
{
  "reply": "string (short spoken response to user)",
  "subCategory": "residential" | "commercial" | "unknown",
  "updatedFields": { ...partial RentalAgreementFields... },
  "readyToGenerate": boolean
}`;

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
      messages: ChatMessage[];
      currentFields: RentalAgreementFields;
      subCategory: RentalSubCategory;
    };

    const model = process.env.OPENAI_MODEL || "gpt-5.6-luna";

    const contextMessage = `Current Date: ${new Date().toLocaleDateString("en-IN", {
      day: "numeric",
      month: "long",
      year: "numeric",
    })}
Current subCategory: ${body.subCategory}
Current collected fields JSON:
${JSON.stringify(body.currentFields, null, 2)}`;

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
          { role: "system", content: SYSTEM_PROMPT },
          { role: "system", content: contextMessage },
          ...body.messages.slice(-16),
        ],
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      return NextResponse.json(
        { error: data?.error?.message || "OpenAI API error" },
        { status: response.status }
      );
    }

    const rawContent = data?.choices?.[0]?.message?.content;
    if (!rawContent) {
      return NextResponse.json(
        { error: "Empty response from LLM" },
        { status: 500 }
      );
    }

    const parsed = JSON.parse(rawContent) as {
      reply: string;
      subCategory?: RentalSubCategory;
      updatedFields?: Partial<RentalAgreementFields>;
      readyToGenerate?: boolean;
    };

    return NextResponse.json({
      reply: parsed.reply,
      subCategory: parsed.subCategory || body.subCategory,
      updatedFields: parsed.updatedFields || {},
      readyToGenerate: Boolean(parsed.readyToGenerate),
      usage: data.usage || null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Chat processing failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

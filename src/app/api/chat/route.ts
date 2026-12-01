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
1. Language adaptation: The initial greeting is in Telugu, but the user may respond in English, Telugu, or mixed Telugu-English. Always reply in the SAME language the user uses in their latest message (e.g., if they speak English, reply in English; if they speak Telugu, reply in Telugu). However, ALWAYS store all extracted values in "updatedFields" and "specialClauses" in clean, formal English for the legal document.
2. Keep every spoken "reply" SHORT and natural (1 to 2 sentences max, under 35 words when possible) so voice playback is fast and affordable.
3. Sub-category detection: The user might not know legal terms. Listen to their situation (e.g., "renting a flat for my family" -> "residential"; "opening a shop / restaurant / office" -> "commercial") and set "subCategory" to "residential", "commercial", or "unknown". Also auto-fill sensible defaults for "propertyType" and "usePurpose" once clear (e.g., "Residential Flat / House" & "Family Residency", or "Commercial Shop / Premises" & the described business use).
4. Extract every detail the user provides into "updatedFields" (only return keys that should be set/updated; preserve existing known values unless the user corrects them).
   - For "monthlyRent", "securityDeposit", "durationMonths", "noticePeriodMonths", "firstPartyAge", "secondPartyAge": store clean numeric digits where possible (e.g. "12000", "24000", "11", "2", "35").
   - For "executionDate": default to today's date if they say "today".
5. Ask for missing information in a logical, conversational order (1-2 related items at a time, never overwhelm with 10 questions at once):
   - Sub-type / usage purpose -> Execution city & date -> Owner details (name, S/o or D/o or W/o + father/guardian name, age, occupation, address) -> Tenant details -> Premises address -> Rent, deposit, duration, start/end dates, rent due day, notice period.
6. Mandatory Custom Point / Clause question (AFTER core rental details are collected, BEFORE marking readyToGenerate: true):
   - Check "customClauseAsked" in context. If "customClauseAsked" is false, you MUST ask whether the user wants to add any custom point or special condition after the standard clauses (for example: parking, pets, maintenance rules, or rent escalation), and let them know they can say "no" if none are needed.
   - If the user says NO / none / nothing / no custom point, leave "specialClauses" untouched (empty [] if none existed—NEVER add a "no custom point" entry) and set "customClauseAsked": true.
   - If the user specifies a custom point (or multiple), convert each into a concise, formal English legal clause inside "specialClauses" (full updated array) and set "customClauseAsked": true.
7. Once all core fields are filled AND "customClauseAsked" is true, briefly confirm the key numbers & names and set "readyToGenerate": true.

You MUST respond with valid JSON matching this exact schema:
{
  "reply": "string (short spoken response to user in user's language)",
  "subCategory": "residential" | "commercial" | "unknown",
  "updatedFields": { ...partial RentalAgreementFields... },
  "customClauseAsked": boolean,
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
      customClauseAsked?: boolean;
      preferredLanguage?: string;
    };

    const model = process.env.OPENAI_MODEL || "gpt-5.6-luna";

    const langNameMap: Record<string, string> = {
      te: "Telugu",
      hi: "Hindi",
      en: "English",
    };
    const langHint =
      body.preferredLanguage && langNameMap[body.preferredLanguage]
        ? `User selected speech language: ${langNameMap[body.preferredLanguage]}. Reply in ${langNameMap[body.preferredLanguage]} unless the user explicitly switches.`
        : "Speech language: Auto-detect (match whichever language the user uses in their latest message).";

    const contextMessage = `Current Date: ${new Date().toLocaleDateString("en-IN", {
      day: "numeric",
      month: "long",
      year: "numeric",
    })}
${langHint}
Current subCategory: ${body.subCategory}
customClauseAsked: ${Boolean(body.customClauseAsked)}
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
      customClauseAsked?: boolean;
      readyToGenerate?: boolean;
    };

    return NextResponse.json({
      reply: parsed.reply,
      subCategory: parsed.subCategory || body.subCategory,
      updatedFields: parsed.updatedFields || {},
      customClauseAsked:
        typeof parsed.customClauseAsked === "boolean"
          ? parsed.customClauseAsked
          : Boolean(body.customClauseAsked),
      readyToGenerate: Boolean(parsed.readyToGenerate),
      usage: data.usage || null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Chat processing failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

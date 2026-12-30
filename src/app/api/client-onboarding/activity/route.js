import { NextResponse } from "next/server";
import { recordClientOnboardingActivity } from "@/lib/onboarding/clientActivity";
import { OnboardingError } from "@/lib/onboarding/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (body, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
export async function POST(req) {
  try {
    if (Number(req.headers.get("content-length")) > 1024) return json({ error: "This activity request is too large." }, 413);
    const text = await req.text();
    if (Buffer.byteLength(text, "utf8") > 1024) return json({ error: "This activity request is too large." }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return json({ error: "Invalid JSON body." }, 400); }
    return json(await recordClientOnboardingActivity(req, body));
  } catch (error) {
    if (error instanceof OnboardingError) return json({ error: error.message, code: error.code }, error.status);
    console.error("Onboarding activity could not be recorded.");
    return json({ error: "Unable to record onboarding activity. Please try again." }, 500);
  }
}

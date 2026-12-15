import { NextResponse } from "next/server";
import { OnboardingError, readOnboarding, saveOnboarding } from "@/lib/onboarding/server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (body, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
function failure(error) {
  if (error instanceof OnboardingError) return json({ error: error.message, code: error.code, ...error.details }, error.status);
  console.error("Client onboarding request failed.");
  return json({ error: "Unable to save or load onboarding. Please try again.", code: "ONBOARDING_UNAVAILABLE" }, 500);
}
export async function GET(req) { try { return json(await readOnboarding(req)); } catch (error) { return failure(error); } }
export async function PATCH(req) {
  try {
    if (Number(req.headers.get("content-length")) > 128 * 1024) return json({ error: "This onboarding request is too large.", code: "ONBOARDING_INVALID_REQUEST" }, 413);
    const text = await req.text();
    if (Buffer.byteLength(text, "utf8") > 128 * 1024) return json({ error: "This onboarding request is too large.", code: "ONBOARDING_INVALID_REQUEST" }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return json({ error: "Invalid JSON body.", code: "ONBOARDING_INVALID_REQUEST" }, 400); }
    return json(await saveOnboarding(req, body));
  } catch (error) { return failure(error); }
}

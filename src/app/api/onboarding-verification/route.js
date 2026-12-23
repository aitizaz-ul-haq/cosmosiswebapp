import { NextResponse } from "next/server";
import { completeOnboardingVerification, readOnboardingVerification, VerificationError } from "@/lib/onboarding/verification";

export const dynamic = "force-dynamic";
const json = (body, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
function failure(error) {
  if (error instanceof VerificationError) return json({ error: error.message, code: error.code }, error.status);
  console.error("Onboarding verification request failed:", error?.name || "Unknown error");
  return json({ error: "Unable to load or complete onboarding verification. Please try again.", code: "VERIFICATION_UNAVAILABLE" }, 500);
}

export async function GET(req) {
  try { return json(await readOnboardingVerification(req)); }
  catch (error) { return failure(error); }
}

export async function POST(req) {
  try {
    const text = await req.text();
    if (text.length > 40000) throw new VerificationError("The verification remarks are too large.", 413, "VERIFICATION_REQUEST_TOO_LARGE");
    let body;
    try { body = JSON.parse(text); }
    catch { throw new VerificationError("A valid onboarding verification request is required.", 400, "VERIFICATION_INVALID_REQUEST"); }
    const result = await completeOnboardingVerification(req, body);
    return json(result.body, result.created ? 201 : 200);
  } catch (error) { return failure(error); }
}

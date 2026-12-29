import { NextResponse } from "next/server";
import { readOnboardingReportHistory, submitOnboardingPhaseReport } from "@/lib/onboarding/reportHistoryService";

export const dynamic = "force-dynamic";
const json = (body, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
function failure(error) {
  if (Number.isInteger(error.status) && error.code?.startsWith("ONBOARDING_REPORT_")) return json({ error: error.message, code: error.code }, error.status);
  console.error("Onboarding report request failed:", error?.name || "Unknown error");
  return json({ error: "Unable to load or save onboarding reports. Please try again.", code: "ONBOARDING_REPORT_UNAVAILABLE" }, 500);
}
export async function GET(req) { try { return json(await readOnboardingReportHistory(req)); } catch (error) { return failure(error); } }
export async function POST(req) {
  try {
    const text = await req.text();
    if (text.length > 40000) return json({ error: "The report is too large.", code: "ONBOARDING_REPORT_INVALID_REQUEST" }, 413);
    let body; try { body = JSON.parse(text); } catch { return json({ error: "A valid report request is required.", code: "ONBOARDING_REPORT_INVALID_REQUEST" }, 400); }
    const result = await submitOnboardingPhaseReport(req, body);
    return json(result.body, result.created ? 201 : 200);
  } catch (error) { return failure(error); }
}

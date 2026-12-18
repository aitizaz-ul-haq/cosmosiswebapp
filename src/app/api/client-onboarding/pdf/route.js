import { onboardingAccount, onboardingScope, OnboardingError } from "@/lib/onboarding/server";
import { filledFormDocument } from "@/lib/onboarding/filledFormDocument";
import { filledPdfFingerprint, prepareFilledOnboardingPdf } from "@/lib/onboarding/pdfDocument";
import { deriveOnboardingState } from "@/lib/onboarding/contract";
import { clientOnboardingBlocked, blockedOnboardingResponse } from "@/lib/clientOnboardingAccess";
import { documentRange } from "@/lib/documentStorage";
import { documentReadScope } from "@/lib/documentAccess";
import ClientProfile from "@/models/ClientProfile";
import FilledOnboardingPdf from "@/models/FilledOnboardingPdf";
import User from "@/models/User";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const validId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
const json = (body, status) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

async function serve(req, head = false) {
  try {
    const actor = await onboardingAccount(req);
    const profileId = new URL(req.url).searchParams.get("profileId");
    if (!validId(profileId)) return json({ error: "A valid client profile is required." }, 400);
    const readScope = await documentReadScope(actor);
    if (!readScope) return json({ error: "Your account is unavailable." }, 403);
    const scope = { ...onboardingScope(actor, profileId), companyId: readScope.companyFilter };
    let profile = await ClientProfile.findOne(scope).select("+onboardingForms _id userId companyId companyName status assignedToUserId sharedWithUserIds documents.uploads accountHolders.isJoint").lean();
    if (!profile) return json({ error: "Filled onboarding form not found." }, 404);
    if (actor.role === "client" && clientOnboardingBlocked(profile.status)) return json(blockedOnboardingResponse(profile.status), 409);
    let document = filledFormDocument(profile);
    if (!document) return json({ error: "The filled onboarding form is available after all phases are submitted." }, 404);
    if (!validId(document.id)) {
      // Older submissions gain the same artifact on first authorized read. Bind
      // it only if the exact submitted snapshot/revision remains current.
      if (!["ongoing", "awaiting_verification", "completed"].includes(profile.status) || !["submitted", "approved"].includes(deriveOnboardingState(profile).status)) {
        return json({ error: "A complete submitted onboarding form is required." }, 409);
      }
      const snapshot = profile.onboardingForms.completedSnapshot;
      const person = await User.findOne({ _id: profile.userId, companyId: profile.companyId, role: "client" }).select("fullName username").lean();
      if (!person) return json({ error: "Filled onboarding form not found." }, 404);
      const prepared = await prepareFilledOnboardingPdf({ profile, snapshot, person });
      const latestScope = await documentReadScope(actor);
      if (!latestScope) return json({ error: "Your account is unavailable." }, 403);
      let cached = await ClientProfile.findOneAndUpdate({ ...scope, companyId: latestScope.companyFilter, status: profile.status,
        "onboardingForms.revision": profile.onboardingForms.revision,
        "onboardingForms.completedSnapshot": snapshot,
      }, { $set: { "onboardingForms.completedSnapshot.filledFormDocument": prepared } }, { new: true, runValidators: true })
        .select("+onboardingForms _id userId companyId status").lean();
      if (!cached) {
        // Concurrent HEAD/GET requests can generate the same immutable artifact.
        // Accept the winner's identical binding, never a changed submission.
        const current = await ClientProfile.findOne({ ...scope, companyId: latestScope.companyFilter }).select("+onboardingForms _id userId companyId status").lean();
        if (current && filledFormDocument(current)?.id === prepared.id
          && filledPdfFingerprint(current.onboardingForms.completedSnapshot) === filledPdfFingerprint(snapshot)) cached = current;
      }
      if (!cached) return json({ error: "Your submitted form changed. Refresh and try again.", code: "ONBOARDING_CONFLICT" }, 409);
      profile = cached;document = filledFormDocument(profile);
    }
    if (actor.role === "client" && clientOnboardingBlocked(profile.status)) return json(blockedOnboardingResponse(profile.status), 409);
    const artifact = await FilledOnboardingPdf.findOne({ _id: document.id, profileId: profile._id, userId: profile.userId, companyId: profile.companyId,
      fingerprint: filledPdfFingerprint(profile.onboardingForms.completedSnapshot) }).select(head ? "_id sizeBytes sha256" : "+bytes sizeBytes sha256").lean();
    if (!artifact || artifact.sizeBytes !== document.sizeBytes || artifact.sha256 !== document.sha256) return json({ error: "Filled onboarding form not found." }, 404);
    const range = documentRange(req.headers.get("range"), artifact.sizeBytes);
    if (!range) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${artifact.sizeBytes}`, "Cache-Control": "private, no-store" } });
    const disposition = new URL(req.url).searchParams.get("download") === "1" ? "attachment" : "inline";
    const headers = { "Content-Type": "application/pdf", "Content-Disposition": `${disposition}; filename="Filled Onboarding Form.pdf"`,
      "Content-Length": String(range.end - range.start + 1), "Accept-Ranges": "bytes", "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff", "X-Frame-Options": "SAMEORIGIN", "Referrer-Policy": "no-referrer", "Cross-Origin-Resource-Policy": "same-origin" };
    if (range.partial) headers["Content-Range"] = `bytes ${range.start}-${range.end}/${artifact.sizeBytes}`;
    const bytes = head ? null : Buffer.isBuffer(artifact.bytes) ? artifact.bytes : Buffer.from(artifact.bytes?.buffer || []);
    if (!head && bytes.length !== artifact.sizeBytes) return json({ error: "Filled onboarding form is unavailable." }, 404);
    return new Response(head ? null : bytes.subarray(range.start, range.end + 1), { status: range.partial ? 206 : 200, headers });
  } catch (error) {
    if (error instanceof OnboardingError) return json({ error: error.message, code: error.code }, error.status);
    console.error("Filled onboarding PDF unavailable:", error?.name || "Error");
    return json({ error: "Unable to open the filled onboarding form. Please try again." }, 500);
  }
}
export function GET(req) { return serve(req); }
export function HEAD(req) { return serve(req, true); }

import { onboardingAccount, onboardingScope, OnboardingError } from "@/lib/onboarding/server";
import { filledFormDocument } from "@/lib/onboarding/filledFormDocument";
import { FILLED_PDF_RENDERER_VERSION, FilledPdfError, commitFilledOnboardingPdf, ensureFilledOnboardingPdfOnDrive, filledPdfFingerprint, prepareFilledOnboardingPdf, readFilledOnboardingPdfArtifactBytes, synchronizeFilledOnboardingPdfCurrent } from "@/lib/onboarding/pdfDocument";
import { getDrivePdfVersionMetadata } from "@/lib/onboarding/drivePdfStorage";
import { FilledPdfBrandingError, loadFilledPdfBranding } from "@/lib/onboarding/pdfBranding";
import { deriveOnboardingState } from "@/lib/onboarding/contract";
import { verificationSnapshot, VerificationError } from "@/lib/onboarding/verification";
import { clientOnboardingBlocked, blockedOnboardingResponse } from "@/lib/clientOnboardingAccess";
import { documentRange } from "@/lib/documentStorage";
import { documentReadScope } from "@/lib/documentAccess";
import { hasImPermission } from "@/lib/imAccess";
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
    if (!hasImPermission(actor, "submittedInformation")) return json({ error: "Your Compliance Officer has disabled submitted information access.", code: "IM_INFORMATION_ACCESS_DENIED" }, 403);
    const params = new URL(req.url).searchParams, profileId = params.get("profileId"), reportId = params.get("reportId");
    if (!validId(profileId)) return json({ error: "A valid client profile is required." }, 400);
    if (params.has("reportId") && !validId(reportId)) return json({ error: "A valid final report is required." }, 400);
    const readScope = await documentReadScope(actor);
    if (!readScope) return json({ error: "Your account is unavailable." }, 403);
    const currentActor = { ...actor, imPermissions: readScope.imPermissions };
    if (!hasImPermission(currentActor, "submittedInformation")) return json({ error: "Your Compliance Officer has disabled submitted information access.", code: "IM_INFORMATION_ACCESS_DENIED" }, 403);
    if (params.get("download") === "1" && !hasImPermission(currentActor, "downloadData")) return json({ error: "Your Compliance Officer has disabled data downloads.", code: "IM_DOWNLOAD_ACCESS_DENIED" }, 403);
    const scope = { ...onboardingScope(actor, profileId), companyId: readScope.companyFilter };
    let profile = await ClientProfile.findOne(scope).select("+onboardingForms +onboardingVerification +onboardingVerificationHistory _id userId companyId companyName status onboardingType onboarding assignedToUserId sharedWithUserIds documents.uploads accountHolders.isJoint").lean();
    if (!profile) return json({ error: "Filled onboarding form not found." }, 404);
    if (actor.role === "client" && clientOnboardingBlocked(profile.status)) return json(blockedOnboardingResponse(profile.status), 409);
    const person = await User.findOne({ _id: profile.userId, companyId: profile.companyId, role: "client" }).select("fullName username").lean();
    if (!person) return json({ error: "Filled onboarding form not found." }, 404);
    let document = filledFormDocument(profile);
    let fingerprint;
    let synchronized = false;
    if (reportId) {
      const report = [profile.onboardingVerification, ...(profile.onboardingVerificationHistory || [])]
        .find((entry) => String(entry?.reportId || "") === reportId.toLowerCase());
      document = report?.documents?.find((entry) => entry.kind === "filled_onboarding_form" && validId(String(entry.id)));
      if (!document) return json({ error: "Filled onboarding form not found." }, 404);
    } else {
      if (!document) return json({ error: "The filled onboarding form is available after all phases are submitted." }, 404);
      const snapshot = profile.onboardingForms.completedSnapshot;
      const branding = await loadFilledPdfBranding({ profile });
      const context = { profile, person, branding };fingerprint = filledPdfFingerprint(snapshot, context);
      const binding = snapshot.filledFormDocument;
      if (!validId(document.id) || binding?.rendererVersion !== FILLED_PDF_RENDERER_VERSION || binding?.fingerprint !== fingerprint
        || binding?.storageProvider !== "google-drive" || binding?.driveBacked !== true) {
        // Upgrade old renderings and current account/company headings without
        // rewriting submitted answers or historical final-report snapshots.
        // The exact snapshot/revision must still win the binding compare-and-swap.
        if (!["ongoing", "awaiting_verification", "im_verification", "compliance_verification", "completed"].includes(profile.status) || !["submitted", "approved"].includes(deriveOnboardingState(profile).status)) {
          return json({ error: "A complete submitted onboarding form is required." }, 409);
        }
        try { verificationSnapshot(profile); }
        catch (error) { if (error instanceof VerificationError) return json({ error: "Filled onboarding form not found." }, 404);throw error; }
        const prepared = await prepareFilledOnboardingPdf({ profile, snapshot, person, branding });
        const latestScope = await documentReadScope(actor);
        if (!latestScope) return json({ error: "Your account is unavailable." }, 403);
        const cached = await commitFilledOnboardingPdf({ profile, document: prepared,
          isCommitted: (current) => filledFormDocument(current)?.id === prepared.id
            && current.onboardingForms?.completedSnapshot?.filledFormDocument?.driveBacked === true
            && filledPdfFingerprint(current.onboardingForms.completedSnapshot, context) === fingerprint,
          commit: () => ClientProfile.findOneAndUpdate({ ...scope, companyId: latestScope.companyFilter, status: profile.status,
          companyName: Object.hasOwn(profile, "companyName") ? profile.companyName : { $exists: false },
          "onboardingForms.revision": profile.onboardingForms.revision,
          "onboardingForms.completedSnapshot": snapshot,
        }, { $set: { "onboardingForms.completedSnapshot.filledFormDocument": prepared } }, { new: true, runValidators: true })
          .select("+onboardingForms _id userId companyId status").lean(),
        });
        if (!cached) return json({ error: "Your submitted form changed. Refresh and try again.", code: "ONBOARDING_CONFLICT" }, 409);
        profile = cached;document = filledFormDocument(profile);synchronized = true;
      }
    }
    if (actor.role === "client" && clientOnboardingBlocked(profile.status)) return json(blockedOnboardingResponse(profile.status), 409);
    let artifact = await FilledOnboardingPdf.findOne({ _id: document.id, profileId: profile._id, userId: profile.userId, companyId: profile.companyId,
      ...(fingerprint ? { fingerprint } : {}) }).select("-bytes").lean();
    if (!artifact || artifact.sizeBytes !== document.sizeBytes || (document.sha256 && artifact.sha256 !== document.sha256)) return json({ error: "Filled onboarding form not found." }, 404);
    artifact = await ensureFilledOnboardingPdfOnDrive({ artifact, profile, removeMongoBytes: true });
    if (!reportId && !synchronized) await synchronizeFilledOnboardingPdfCurrent({ profile, artifact });
    const range = documentRange(req.headers.get("range"), artifact.sizeBytes);
    if (!range) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${artifact.sizeBytes}`, "Cache-Control": "private, no-store" } });
    const disposition = new URL(req.url).searchParams.get("download") === "1" ? "attachment" : "inline";
    const headers = { "Content-Type": "application/pdf", "Content-Disposition": `${disposition}; filename="Filled Onboarding Form.pdf"`,
      "Content-Length": String(range.end - range.start + 1), "Accept-Ranges": "bytes", "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff", "X-Frame-Options": "SAMEORIGIN", "Referrer-Policy": "no-referrer", "Cross-Origin-Resource-Policy": "same-origin" };
    if (range.partial) headers["Content-Range"] = `bytes ${range.start}-${range.end}/${artifact.sizeBytes}`;
    if (head) await getDrivePdfVersionMetadata({ profile, artifact });
    const bytes = head ? null : await readFilledOnboardingPdfArtifactBytes({ artifact, profile });
    if (!head && bytes.length !== artifact.sizeBytes) return json({ error: "Filled onboarding form is unavailable." }, 404);
    return new Response(head ? null : bytes.subarray(range.start, range.end + 1), { status: range.partial ? 206 : 200, headers });
  } catch (error) {
    if (error instanceof OnboardingError) return json({ error: error.message, code: error.code }, error.status);
    if (error instanceof FilledPdfError || error instanceof FilledPdfBrandingError) return json({ error: error.message, code: error.code }, error.status);
    console.error("Filled onboarding PDF unavailable:", error?.name || "Error");
    return json({ error: "Unable to open the filled onboarding form. Please try again." }, 500);
  }
}
export function GET(req) { return serve(req); }
export function HEAD(req) { return serve(req, true); }

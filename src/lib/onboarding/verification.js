import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { verifyToken } from "@/lib/auth";
import { hasImPermission, normalizeImPermissions } from "@/lib/imAccess";
import ClientProfile from "@/models/ClientProfile";
import User from "@/models/User";
import { ONBOARDING_PHASES, formsFromProfile, deriveOnboardingState, isFieldApplicable, isJointAnswers } from "./contract";
import { FilledPdfError, commitFilledOnboardingPdf, filledPdfBindingCurrent, prepareFilledOnboardingPdf, synchronizeFilledOnboardingPdfCurrent } from "./pdfDocument";
import { loadFilledPdfBranding } from "./pdfBranding";
import { filledFormDocument } from "./filledFormDocument";
import { pendingPhaseReports } from "./reportHistory";

const PROFILE_FIELDS = "_id userId companyId companyName assignedToUserId sharedWithUserIds status onboardingType onboarding documents.uploads accountHolders.isJoint +onboardingForms +onboardingReportEvents +onboardingVerification +onboardingVerificationHistory +onboardingImVerification +onboardingImVerificationHistory";
const id = (value) => String(value?._id || value || "");
const validId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
const dateString = (value) => value && Number.isFinite(new Date(value).getTime()) ? new Date(value).toISOString() : null;
const requestIdValid = (value) => typeof value === "string" && /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(value);
export class VerificationError extends Error {
  constructor(message, status = 400, code = "VERIFICATION_INVALID_REQUEST") { super(message); this.status = status; this.code = code; }
}
const fail = (message, status, code) => { throw new VerificationError(message, status, code); };
const unavailable = () => fail("The complete submitted onboarding form and its documents are required for verification.", 409, "VERIFICATION_NOT_READY");

export function validateVerificationInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some((key) => !["profileId", "revision", "remarks", "requestId"].includes(key))) {
    fail("Only the client, saved revision, verification remarks and request ID may be submitted.");
  }
  if (!validId(body.profileId)) fail("A valid client profile is required.");
  if (!Number.isSafeInteger(body.revision) || body.revision < 0) fail("A valid saved revision is required.");
  if (!requestIdValid(body.requestId)) fail("A valid verification request ID is required.");
  if (typeof body.remarks !== "string" || !body.remarks.trim()) fail("Enter your verification remarks.");
  const remarks = body.remarks.trim();
  if (remarks.length > 10000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(remarks)) fail("Verification remarks must be valid text of no more than 10,000 characters.");
  return { profileId: body.profileId.toLowerCase(), revision: body.revision, requestId: body.requestId.toLowerCase(), remarks };
}

async function currentAccount(actor) {
  return User.findOne({ _id: actor.id, companyId: actor.companyId, role: actor.role, isActive: { $ne: false } }).select("_id role companyId fullName username email imPermissions").lean();
}
async function verificationAccount(req) {
  const claims = await verifyToken(req);
  if (!claims) fail("Unauthorized", 401, "VERIFICATION_UNAUTHORIZED");
  if (!["rm", "supervisor"].includes(claims.role) || !validId(claims.id) || !validId(claims.companyId)) fail("Forbidden", 403, "VERIFICATION_FORBIDDEN");
  const actor = { id: claims.id.toLowerCase(), companyId: claims.companyId.toLowerCase(), role: claims.role };
  await connectToDatabase();
  const person = await currentAccount(actor);
  if (!person) fail("Your account is unavailable.", 403, "VERIFICATION_FORBIDDEN");
  return { ...actor, fullName: person.fullName, username: person.username, email: person.email,
    imPermissions: normalizeImPermissions(person.imPermissions) };
}
const canReviewSubmission = (actor) => hasImPermission(actor, "submittedInformation") && hasImPermission(actor, "submittedDocuments");
const requireSubmissionAccess = (actor) => {
  if (!canReviewSubmission(actor)) fail("Submitted information and document access are required to review this submission.", 403, "IM_SUBMISSION_ACCESS_DENIED");
};

export function verificationScope(actor, profileId) {
  return { companyId: actor.companyId, ...(profileId ? { _id: profileId } : {}),
    ...(actor.role === "rm" ? { $or: [{ assignedToUserId: actor.id }, { sharedWithUserIds: actor.id }] } : {}),
  };
}

function documentBinding(document, snapshot = false) {
  return {
    storageId: id(document.storageId), storageProvider: document.storageProvider || "gridfs",
    storageConnectionId: id(document.storageConnectionId), driveFileId: document.driveFileId || "",
    category: document.category || "Other Documents", mimeType: document.mimeType || "", sizeBytes: document.sizeBytes ?? null,
    name: snapshot ? document.name || "Document" : document.originalName || document.label || "Document",
    uploadedAt: dateString(document.uploadedAt),
  };
}
const stable = (entries) => JSON.stringify([...entries].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))));

// A legacy percentage or phase flag cannot make an incomplete record verifiable.
// The final answer/document snapshot must still match the current saved forms.
export function verificationSnapshot(profile) {
  const snapshot = profile.onboardingForms?.completedSnapshot;
  if ((profile.onboardingType || "individual") !== "individual" || !snapshot || !dateString(snapshot.submittedAt)
    || !Array.isArray(snapshot.phases) || snapshot.phases.length !== ONBOARDING_PHASES.length || !Array.isArray(snapshot.documents)) unavailable();
  const uploads = profile.documents?.uploads || [];
  if (uploads.some((upload) => !validId(id(upload.storageId)) || !["gridfs", "google-drive"].includes(upload.storageProvider || "gridfs") || upload.deletedAt)) unavailable();
  const currentDocuments = uploads.map((upload) => documentBinding(upload));
  const savedDocuments = snapshot.documents.map((upload) => documentBinding(upload, true));
  if (new Set(savedDocuments.map((document) => document.storageId)).size !== savedDocuments.length
    || savedDocuments.some((document) => !validId(document.storageId) || (document.sizeBytes !== null && (!Number.isSafeInteger(document.sizeBytes) || document.sizeBytes <= 0)))
    || stable(currentDocuments) !== stable(savedDocuments)
    || !savedDocuments.some((document) => document.category === "Identity")
    || !savedDocuments.some((document) => document.category === "Proof of Address")) unavailable();
  const forms = formsFromProfile(profile);
  const context = { uploads: currentDocuments, isJoint: profile.accountHolders?.isJoint === true || isJointAnswers(forms["1"]?.answers) };
  const onboarding = deriveOnboardingState({ forms, ...context });
  if (onboarding.progress !== 100 || onboarding.completedSteps.length !== ONBOARDING_PHASES.length) unavailable();
  const phases = ONBOARDING_PHASES.map((definition) => {
    const saved = forms[String(definition.phase)], record = snapshot.phases.find((entry) => entry.phase === definition.phase);
    if (!record || !Array.isArray(record.answers) || dateString(record.completedAt) !== dateString(saved.completedAt)
      || !saved.completedAt || saved.sections.some((entry) => !entry.completedAt)) unavailable();
    const answers = definition.sections.flatMap((section) => section.fields)
      .filter((field) => Object.hasOwn(saved.answers, field.name) && isFieldApplicable(field, saved.answers, context))
      .map((field) => ({ name: field.name, value: saved.answers[field.name] }));
    if (stable(answers) !== stable(record.answers.map(({ name, value }) => ({ name, value })))) unavailable();
    return { id: definition.phase, title: definition.name, completed: true, completedAt: dateString(saved.completedAt) };
  });
  return { snapshot, onboarding, phases, documents: savedDocuments.map((document) => ({
    id: document.storageId, name: document.name, category: document.category, kind: "uploaded_document",
    storageProvider: document.storageProvider, mimeType: document.mimeType, sizeBytes: document.sizeBytes,
    uploadedAt: document.uploadedAt, url: `/api/client-documents/file/${document.storageId}`,
  })) };
}

function reportDocuments(profile, snapshot, documents) {
  const filled = filledFormDocument({ ...profile, onboardingForms: { ...profile.onboardingForms, completedSnapshot: snapshot } });
  return filled ? [...documents, { id: id(filled.id), name: filled.name, category: filled.category || "Filled Onboarding Form", kind: "filled_onboarding_form",
    storageProvider: "google-drive", mimeType: "application/pdf", sizeBytes: filled.sizeBytes ?? null,
    uploadedAt: dateString(filled.uploadedAt) || dateString(snapshot.submittedAt), url: `/api/client-onboarding/pdf?profileId=${id(profile._id)}`,
  }] : documents;
}

function serializeImVerification(verification) {
  if (!verification?.requestId) return null;
  return { requestId: verification.requestId, authorId: id(verification.authorId), authorName: verification.authorName,
    remarks: verification.remarks, revision: verification.revision, submittedAt: dateString(verification.submittedAt),
    createdAt: dateString(verification.verifiedAt), verifiedAt: dateString(verification.verifiedAt) };
}
export function serializeFinalReport(profile, report = profile.onboardingVerification) {
  if (!report?.reportId) return null;
  return {
    id: id(report.reportId), profileId: id(profile._id), title: "Final Onboarding Report", requestId: report.requestId,
    createdAt: dateString(report.completedAt), authorId: id(report.authorId), authorName: report.authorName,
    clientName: report.clientName, remarks: report.remarks,
    imVerification: serializeImVerification(report.imVerification), imVerificationRemarks: report.imVerification?.remarks || "",
    complianceVerificationRemarks: report.imVerification ? report.remarks : "",
    complianceVerification: report.imVerification ? { remarks: report.remarks, authorId: id(report.authorId), authorName: report.authorName,
      createdAt: dateString(report.completedAt), verifiedAt: dateString(report.completedAt) } : null,
    submittedAt: dateString(report.submittedAt), revision: report.revision,
    onboardingType: "individual", progress: 100,
    phases: (report.phases || []).map((phase) => ({ id: phase.id, title: phase.title, completed: phase.completed === true, completedAt: dateString(phase.completedAt) })),
    documents: (report.documents || []).map((document) => ({ id: document.id, name: document.name, category: document.category, kind: document.kind,
      mimeType: document.mimeType, sizeBytes: document.sizeBytes ?? null, uploadedAt: dateString(document.uploadedAt),
      url: document.kind === "filled_onboarding_form" ? `/api/client-onboarding/pdf?profileId=${id(profile._id)}&reportId=${id(report.reportId)}` : `/api/client-documents/file/${document.id}`,
    })),
  };
}

async function peopleFor(profiles, companyId) {
  const ids = [...new Set(profiles.flatMap((profile) => [profile.userId, profile.assignedToUserId]).filter(Boolean).map(id))];
  const people = ids.length ? await User.find({ _id: { $in: ids }, companyId, role: { $in: ["client", "rm"] } }).select("_id role fullName username email isActive").lean() : [];
  return new Map(people.map((person) => [id(person._id), person]));
}

const verificationStage = (profile) => ["awaiting_verification", "ongoing"].includes(profile.status) ? "im_verification" : profile.status;
const currentImVerification = (profile) => {
  const review = profile.onboardingImVerification;
  return Boolean(review?.requestId && review.remarks?.trim() && validId(id(review.authorId)) && dateString(review.verifiedAt)
    && review.revision === profile.onboardingForms?.revision
    && dateString(review.submittedAt) === dateString(profile.onboardingForms?.completedSnapshot?.submittedAt));
};

export function serializeVerificationClient(profile, actor, people, verified = verificationSnapshot(profile)) {
  const person = people.get(id(profile.userId));
  if (!person || person.role !== "client") return null;
  const manager = people.get(id(profile.assignedToUserId));
  const assignedRm = manager?.role === "rm" && manager.isActive !== false ? { id: id(manager._id), name: manager.fullName || manager.username || "", email: manager.email?.trim() || "" } : null;
  const visibleReport = (report) => report && !hasImPermission(actor, "submittedDocuments") ? { ...report, documents: [] } : report;
  const finalReport = visibleReport(serializeFinalReport(profile)), status = verificationStage(profile);
  const phaseReports = pendingPhaseReports(profile, actor, person.fullName || person.username || "Client");
  const canVerify = canReviewSubmission(actor) && !finalReport && (actor.role === "rm" ? assignedRm?.id === actor.id && status === "im_verification" && phaseReports.length === 0
    : status === "compliance_verification" && currentImVerification(profile));
  return { profileId: id(profile._id), userId: id(profile.userId), companyId: id(profile.companyId), fullName: person.fullName || person.username || "Client",
    username: person.username || "", email: person.email || "", status, assignedRm,
    onboarding: { ...verified.onboarding, ...(status === "completed" ? { status: "approved", approvedAt: dateString(profile.onboarding?.approvedAt) || finalReport?.createdAt } : {}) },
    revision: profile.onboardingForms?.revision || 0, submittedAt: dateString(verified.snapshot.submittedAt), verifiedAt: finalReport?.createdAt || null,
    canVerify, canComplete: canVerify, imVerification: serializeImVerification(profile.onboardingImVerification || profile.onboardingVerification?.imVerification),
    phases: verified.phases, documents: hasImPermission(actor, "submittedDocuments") ? reportDocuments(profile, verified.snapshot, verified.documents) : [], finalReport, pendingPhaseReports: phaseReports,
    previousReports: (profile.onboardingVerificationHistory || []).map((report) => visibleReport(serializeFinalReport(profile, report))).filter(Boolean),
  };
}

export async function readOnboardingVerification(req) {
  const actor = await verificationAccount(req);
  const params = new URL(req.url).searchParams, profileId = params.get("profileId"), records = params.get("records") === "1";
  if (params.has("profileId") && !validId(profileId)) fail("A valid client profile is required.");
  if (profileId) requireSubmissionAccess(actor);
  const imCandidates = { $or: [{ status: { $in: ["awaiting_verification", "im_verification"] } }, { status: "ongoing", "onboardingForms.completedSnapshot.submittedAt": { $exists: true } }] };
  const candidates = profileId ? { $or: [imCandidates, { status: { $in: ["compliance_verification", "completed"] } }] }
    : records ? { status: "completed" } : actor.role === "rm" ? imCandidates : { status: "compliance_verification" };
  const profiles = profileId ? [await ClientProfile.findOne({ ...verificationScope(actor, profileId.toLowerCase()), $and: [candidates] }).select(PROFILE_FIELDS).lean()].filter(Boolean)
    : await ClientProfile.find({ ...verificationScope(actor), $and: [candidates] }).select(PROFILE_FIELDS).sort({ "onboarding.submittedAt": -1, _id: -1 }).lean();
  if (profileId && !profiles.length) fail("This client is unavailable for verification.", 404, "VERIFICATION_NOT_FOUND");
  const people = await peopleFor(profiles, actor.companyId), clients = [];
  for (const profile of profiles) {
    let verified;
    try { verified = verificationSnapshot(profile); }
    catch (error) { if (profileId || !(error instanceof VerificationError)) throw error; continue; }
    if (verificationStage(profile) === "compliance_verification" && !currentImVerification(profile)) {
      if (profileId) unavailable();
      continue;
    }
    const client = serializeVerificationClient(profile, actor, people, verified);
    if (client) clients.push(client);
  }
  if (profileId && !clients.length) fail("This client is unavailable for verification.", 404, "VERIFICATION_NOT_FOUND");
  return { success: true, ...(profileId ? { client: clients[0] } : { clients }), serverTime: new Date().toISOString() };
}

const sameVerification = (profile, actor, input) => {
  const review = actor.role === "rm" ? profile.onboardingImVerification : profile.onboardingVerification;
  return (actor.role === "rm" ? ["compliance_verification", "completed"].includes(profile.status) && currentImVerification(profile) : profile.status === "completed")
    && review?.requestId === input.requestId && id(review.authorId) === actor.id && review.revision === input.revision && review.remarks === input.remarks;
};
const verificationResult = (profile, actor, people, created = false) => ({ created, body: { success: true,
  client: serializeVerificationClient(profile, actor, people), report: serializeFinalReport(profile), serverTime: new Date().toISOString(),
} });

export async function completeOnboardingVerification(req, body) {
  const actor = await verificationAccount(req), input = validateVerificationInput(body);
  requireSubmissionAccess(actor);
  const profile = await ClientProfile.findOne(verificationScope(actor, input.profileId)).select(PROFILE_FIELDS).lean();
  if (!profile) fail("This client is unavailable for verification.", 404, "VERIFICATION_NOT_FOUND");
  const imStage = actor.role === "rm";
  // Shared managers may review; only the assigned manager submits the IM decision.
  if (imStage && id(profile.assignedToUserId) !== actor.id) fail("Only this client's assigned Investment Manager can verify this submission.", 403, "VERIFICATION_FORBIDDEN");
  const people = await peopleFor([profile], actor.companyId);
  if (sameVerification(profile, actor, input)) {
    try { await synchronizeFilledOnboardingPdfCurrent({ profile }); }
    catch (error) { if (error instanceof FilledPdfError) fail(error.message, error.status, error.code);throw error; }
    return verificationResult(profile, actor, people);
  }
  if (imStage && pendingPhaseReports(profile, actor).length) fail("Submit all required phase completion reports before IM verification.", 409, "VERIFICATION_PHASE_REPORTS_REQUIRED");
  const field = imStage ? "onboardingImVerification" : "onboardingVerification";
  const historyField = imStage ? "onboardingImVerificationHistory" : "onboardingVerificationHistory";
  const reused = await ClientProfile.findOne({ companyId: actor.companyId, $or: [
    { [`${field}.authorId`]: actor.id, [`${field}.requestId`]: input.requestId },
    { [historyField]: { $elemMatch: { authorId: actor.id, requestId: input.requestId } } },
  ] }).select("_id").lean();
  if (reused) fail("This verification request ID was already used. Reload before verifying this submission.", 409, "VERIFICATION_CONFLICT");
  if (profile.onboardingVerification?.reportId || (imStage ? verificationStage(profile) !== "im_verification" : profile.status !== "compliance_verification" || !currentImVerification(profile))) {
    fail(imStage ? "This submission is no longer awaiting IM verification." : "Investment Manager verification must be completed before Compliance Officer verification.", 409, "VERIFICATION_CONFLICT");
  }
  if (profile.onboardingForms?.revision !== input.revision) fail("The submitted form changed. Reload it before verifying.", 409, "VERIFICATION_CONFLICT");
  const verified = verificationSnapshot(profile), person = people.get(id(profile.userId));
  if (!person || person.role !== "client") fail("This client is unavailable for verification.", 404, "VERIFICATION_NOT_FOUND");
  let snapshot = verified.snapshot;
  let branding;
  try { branding = await loadFilledPdfBranding({ profile }); }
  catch { fail("The filled onboarding form could not be prepared. Please try again.", 503, "VERIFICATION_PDF_UNAVAILABLE"); }
  if (!filledPdfBindingCurrent({ profile, snapshot, person, branding })) {
    let document;
    try { document = await prepareFilledOnboardingPdf({ profile, snapshot: structuredClone(snapshot), person, branding }); }
    catch { fail("The filled onboarding form could not be prepared. Please try again.", 503, "VERIFICATION_PDF_UNAVAILABLE"); }
    snapshot = { ...snapshot, filledFormDocument: document };
  }
  const author = await currentAccount(actor);
  if (!author) fail("Your account is unavailable.", 403, "VERIFICATION_FORBIDDEN");
  requireSubmissionAccess({ ...actor, imPermissions: normalizeImPermissions(author.imPermissions) });
  const now = new Date(), authorName = author.fullName?.trim() || author.username?.trim() || (imStage ? "Investment Manager" : "Compliance Officer");
  const review = { requestId: input.requestId, authorId: actor.id, authorName, remarks: input.remarks, revision: input.revision,
    submittedAt: new Date(snapshot.submittedAt), verifiedAt: now };
  const report = imStage ? null : { reportId: new mongoose.Types.ObjectId(), requestId: input.requestId, authorId: actor.id,
    authorName, clientName: person.fullName || person.username || "Client", imVerification: profile.onboardingImVerification,
    remarks: input.remarks, revision: input.revision, submittedAt: new Date(snapshot.submittedAt), completedAt: now,
    phases: verified.phases, documents: reportDocuments(profile, snapshot, verified.documents),
  };
  await ClientProfile.init();
  let updated;
  try {
    updated = await commitFilledOnboardingPdf({ profile, document: snapshot.filledFormDocument,
      isCommitted: (current) => sameVerification(current, actor, input),
      commit: () => ClientProfile.findOneAndUpdate({
        _id: profile._id, companyId: actor.companyId, userId: profile.userId, assignedToUserId: profile.assignedToUserId,
        status: profile.status, onboardingType: profile.onboardingType || { $exists: false },
        "onboardingForms.revision": input.revision, "onboardingForms.completedSnapshot": verified.snapshot,
        "documents.uploads": profile.documents?.uploads || [], "onboardingVerification.reportId": { $exists: false },
        onboardingImVerification: profile.onboardingImVerification || null,
        ...(imStage && profile.onboardingReportEvents ? { onboardingReportEvents: profile.onboardingReportEvents } : {}),
      }, { $set: {
        ...(imStage ? { status: "compliance_verification", onboardingImVerification: review, "onboarding.status": "submitted" }
          : { status: "completed", onboardingVerification: report, "onboarding.status": "approved", "onboarding.approvedAt": now }),
        "onboardingForms.completedSnapshot": snapshot, updatedByUserId: actor.id, updatedByNameSnapshot: authorName,
      } }, { new: true, runValidators: true }).select(PROFILE_FIELDS).lean(),
    });
  } catch (error) {
    if (error instanceof FilledPdfError) fail(error.message, error.status, error.code);
    if (error?.code !== 11000) throw error;
    fail("This verification request ID was already used. Reload the verification list.", 409, "VERIFICATION_CONFLICT");
  }
  if (!updated) {
    const current = await ClientProfile.findOne(verificationScope(actor, input.profileId)).select(PROFILE_FIELDS).lean();
    if (current && (!imStage || id(current.assignedToUserId) === actor.id) && sameVerification(current, actor, input)) return verificationResult(current, actor, people);
    fail("The submitted form, documents, verification or manager assignment changed. Reload before verifying.", 409, "VERIFICATION_CONFLICT");
  }
  return verificationResult(updated, actor, people, true);
}

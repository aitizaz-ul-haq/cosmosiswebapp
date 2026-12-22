import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { verifyToken } from "@/lib/auth";
import ClientProfile from "@/models/ClientProfile";
import User from "@/models/User";
import { ONBOARDING_PHASES, formsFromProfile, deriveOnboardingState, isFieldApplicable, isJointAnswers } from "./contract";
import { FilledPdfError, commitFilledOnboardingPdf, filledPdfBindingCurrent, prepareFilledOnboardingPdf, synchronizeFilledOnboardingPdfCurrent } from "./pdfDocument";
import { loadFilledPdfBranding } from "./pdfBranding";
import { filledFormDocument } from "./filledFormDocument";

const PROFILE_FIELDS = "_id userId companyId companyName assignedToUserId sharedWithUserIds status onboardingType onboarding documents.uploads accountHolders.isJoint +onboardingForms +onboardingVerification +onboardingVerificationHistory";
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
    fail("Only the client, saved revision, final remarks and request ID may be submitted.");
  }
  if (!validId(body.profileId)) fail("A valid client profile is required.");
  if (!Number.isSafeInteger(body.revision) || body.revision < 0) fail("A valid saved revision is required.");
  if (!requestIdValid(body.requestId)) fail("A valid completion request ID is required.");
  if (typeof body.remarks !== "string" || !body.remarks.trim()) fail("Enter your final onboarding remarks.");
  const remarks = body.remarks.trim();
  if (remarks.length > 10000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(remarks)) fail("Final remarks must be valid text of no more than 10,000 characters.");
  return { profileId: body.profileId.toLowerCase(), revision: body.revision, requestId: body.requestId.toLowerCase(), remarks };
}

async function currentAccount(actor) {
  return User.findOne({ _id: actor.id, companyId: actor.companyId, role: actor.role, isActive: { $ne: false } }).select("_id role companyId fullName username email").lean();
}
async function verificationAccount(req, write = false) {
  const claims = verifyToken(req);
  if (!claims) fail("Unauthorized", 401, "VERIFICATION_UNAUTHORIZED");
  if (!(write ? claims.role === "rm" : ["rm", "supervisor"].includes(claims.role)) || !validId(claims.id) || !validId(claims.companyId)) fail("Forbidden", 403, "VERIFICATION_FORBIDDEN");
  const actor = { id: claims.id.toLowerCase(), companyId: claims.companyId.toLowerCase(), role: claims.role };
  await connectToDatabase();
  const person = await currentAccount(actor);
  if (!person) fail("Your account is unavailable.", 403, "VERIFICATION_FORBIDDEN");
  return { ...actor, fullName: person.fullName, username: person.username, email: person.email };
}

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

export function serializeFinalReport(profile, report = profile.onboardingVerification) {
  if (!report?.reportId) return null;
  return {
    id: id(report.reportId), profileId: id(profile._id), title: "Final Onboarding Report", requestId: report.requestId,
    createdAt: dateString(report.completedAt), authorId: id(report.authorId), authorName: report.authorName,
    clientName: report.clientName, remarks: report.remarks, submittedAt: dateString(report.submittedAt), revision: report.revision,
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

export function serializeVerificationClient(profile, actor, people, verified = verificationSnapshot(profile)) {
  const person = people.get(id(profile.userId));
  if (!person || person.role !== "client") return null;
  const manager = people.get(id(profile.assignedToUserId));
  const assignedRm = manager?.role === "rm" && manager.isActive !== false ? { id: id(manager._id), name: manager.fullName || manager.username || "", email: manager.email?.trim() || "" } : null;
  const finalReport = serializeFinalReport(profile);
  const status = profile.status === "ongoing" ? "awaiting_verification" : profile.status;
  return { profileId: id(profile._id), userId: id(profile.userId), companyId: id(profile.companyId), fullName: person.fullName || person.username || "Client",
    username: person.username || "", email: person.email || "", status, assignedRm,
    onboarding: { ...verified.onboarding, ...(status === "completed" ? { status: "approved", approvedAt: dateString(profile.onboarding?.approvedAt) || finalReport?.createdAt } : {}) },
    revision: profile.onboardingForms?.revision || 0, submittedAt: dateString(verified.snapshot.submittedAt), verifiedAt: finalReport?.createdAt || null,
    canComplete: actor.role === "rm" && assignedRm?.id === actor.id && status === "awaiting_verification" && !finalReport,
    phases: verified.phases, documents: reportDocuments(profile, verified.snapshot, verified.documents), finalReport,
    previousReports: (profile.onboardingVerificationHistory || []).map((report) => serializeFinalReport(profile, report)).filter(Boolean),
  };
}

export async function readOnboardingVerification(req) {
  const actor = await verificationAccount(req);
  const params = new URL(req.url).searchParams, profileId = params.get("profileId");
  if (params.has("profileId") && !validId(profileId)) fail("A valid client profile is required.");
  const candidates = { $or: [{ status: { $in: ["awaiting_verification", "completed"] } }, { status: "ongoing", "onboardingForms.completedSnapshot.submittedAt": { $exists: true } }] };
  const profiles = profileId ? [await ClientProfile.findOne({ ...verificationScope(actor, profileId.toLowerCase()), $and: [candidates] }).select(PROFILE_FIELDS).lean()].filter(Boolean)
    : await ClientProfile.find({ ...verificationScope(actor), $and: [candidates] }).select(PROFILE_FIELDS).sort({ "onboarding.submittedAt": -1, _id: -1 }).lean();
  if (profileId && !profiles.length) fail("This client is unavailable for verification.", 404, "VERIFICATION_NOT_FOUND");
  const people = await peopleFor(profiles, actor.companyId), clients = [];
  for (const profile of profiles) {
    let verified;
    try { verified = verificationSnapshot(profile); }
    catch (error) { if (profileId || !(error instanceof VerificationError)) throw error; continue; }
    const client = serializeVerificationClient(profile, actor, people, verified);
    if (client) clients.push(client);
  }
  if (profileId && !clients.length) fail("This client is unavailable for verification.", 404, "VERIFICATION_NOT_FOUND");
  return { success: true, ...(profileId ? { client: clients[0] } : { clients }), serverTime: new Date().toISOString() };
}

const sameCompletion = (profile, actor, input) => {
  const report = profile.onboardingVerification;
  return profile.status === "completed" && report?.requestId === input.requestId && id(report.authorId) === actor.id && report.revision === input.revision && report.remarks === input.remarks;
};

export async function completeOnboardingVerification(req, body) {
  const actor = await verificationAccount(req, true), input = validateVerificationInput(body);
  const profile = await ClientProfile.findOne(verificationScope(actor, input.profileId)).select(PROFILE_FIELDS).lean();
  if (!profile) fail("This client is unavailable for verification.", 404, "VERIFICATION_NOT_FOUND");
  // Shared managers may review; only the currently assigned Investment Manager completes.
  if (id(profile.assignedToUserId) !== actor.id) fail("Only this client's assigned Investment Manager can complete verification.", 403, "VERIFICATION_FORBIDDEN");
  const people = await peopleFor([profile], actor.companyId);
  if (sameCompletion(profile, actor, input)) {
    try { await synchronizeFilledOnboardingPdfCurrent({ profile }); }
    catch (error) { if (error instanceof FilledPdfError) fail(error.message, error.status, error.code);throw error; }
    return { created: false, body: { success: true, client: serializeVerificationClient(profile, actor, people), report: serializeFinalReport(profile), serverTime: new Date().toISOString() } };
  }
  if ((profile.onboardingVerificationHistory || []).some((report) => report.requestId === input.requestId && id(report.authorId) === actor.id)) {
    fail("This completion request ID belongs to an earlier report. Reload before completing verification.", 409, "VERIFICATION_CONFLICT");
  }
  const archivedRequest = await ClientProfile.findOne({ companyId: actor.companyId,
    onboardingVerificationHistory: { $elemMatch: { authorId: actor.id, requestId: input.requestId } },
  }).select("_id").lean();
  if (archivedRequest) fail("This completion request ID belongs to an earlier report. Reload before completing verification.", 409, "VERIFICATION_CONFLICT");
  if (profile.onboardingVerification?.reportId || !["awaiting_verification", "ongoing"].includes(profile.status)) fail("This onboarding verification has already been completed or is no longer available.", 409, "VERIFICATION_CONFLICT");
  if (profile.onboardingForms?.revision !== input.revision) fail("The submitted form changed. Reload it before completing verification.", 409, "VERIFICATION_CONFLICT");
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
  const now = new Date(), report = { reportId: new mongoose.Types.ObjectId(), requestId: input.requestId, authorId: actor.id,
    authorName: author.fullName?.trim() || author.username?.trim() || "Investment Manager", clientName: person.fullName || person.username || "Client",
    remarks: input.remarks, revision: input.revision, submittedAt: new Date(snapshot.submittedAt), completedAt: now,
    phases: verified.phases, documents: reportDocuments(profile, snapshot, verified.documents),
  };
  await ClientProfile.init();
  let updated;
  try {
    updated = await commitFilledOnboardingPdf({ profile, document: snapshot.filledFormDocument,
      isCommitted: (current) => sameCompletion(current, actor, input),
      commit: () => ClientProfile.findOneAndUpdate({
      _id: profile._id, companyId: actor.companyId, userId: profile.userId, assignedToUserId: actor.id,
      status: profile.status, onboardingType: profile.onboardingType || { $exists: false },
      "onboardingForms.revision": input.revision, "onboardingForms.completedSnapshot": verified.snapshot,
      "documents.uploads": profile.documents?.uploads || [], "onboardingVerification.reportId": { $exists: false },
    }, { $set: {
      status: "completed", onboardingVerification: report, "onboardingForms.completedSnapshot": snapshot,
      "onboarding.status": "approved", "onboarding.approvedAt": now, updatedByUserId: actor.id, updatedByNameSnapshot: report.authorName,
    } }, { new: true, runValidators: true }).select(PROFILE_FIELDS).lean(),
    });
  } catch (error) {
    if (error instanceof FilledPdfError) fail(error.message, error.status, error.code);
    if (error?.code !== 11000) throw error;
    fail("This completion request ID was already used. Reload the verification list.", 409, "VERIFICATION_CONFLICT");
  }
  if (!updated) {
    const current = await ClientProfile.findOne(verificationScope(actor, input.profileId)).select(PROFILE_FIELDS).lean();
    if (current && id(current.assignedToUserId) === actor.id && sameCompletion(current, actor, input)) return { created: false, body: { success: true, client: serializeVerificationClient(current, actor, people), report: serializeFinalReport(current), serverTime: new Date().toISOString() } };
    fail("The submitted form, documents or manager assignment changed. Reload before completing verification.", 409, "VERIFICATION_CONFLICT");
  }
  return { created: true, body: { success: true, client: serializeVerificationClient(updated, actor, people), report: serializeFinalReport(updated), serverTime: now.toISOString() } };
}

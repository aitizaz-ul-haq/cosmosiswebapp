import { connectToDatabase } from "@/lib/mongodb";
import { verifyToken } from "@/lib/auth";
import { hasImPermission, normalizeImPermissions } from "@/lib/imAccess";
import { blockedOnboardingResponse, clientOnboardingBlocked, clientOnboardingEditable, clientOnboardingAnswersEditable, effectiveClientStatus } from "@/lib/clientOnboardingAccess";
import { FilledPdfError, commitFilledOnboardingPdf, prepareFilledOnboardingPdf, synchronizeFilledOnboardingPdfCurrent } from "./pdfDocument";
import { FilledPdfBrandingError } from "./pdfBranding";
import { filledFormDocument } from "./filledFormDocument";
import { verificationSnapshot } from "./verification";
import { phaseCompletionEvents } from "./reportHistory";
import { assertInternalNotificationCapacity, createInternalNotificationEvent } from "@/lib/internalNotificationEvents";
import ClientProfile from "@/models/ClientProfile";
import User from "@/models/User";
import { getDocumentProvider } from "@/lib/storage/documentProvider";
import { ONBOARDING_PHASES, getPhaseDefinition, getSectionDefinition, formsFromProfile, deriveOnboardingState, sectionValidation, phaseValidation, isJointAnswers, isFieldApplicable, buildSavedSubmissions } from "./contract";

const validId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
const dateString = (value) => value && !Number.isNaN(new Date(value).getTime()) ? new Date(value).toISOString() : null;
const id = (value) => String(value?._id || value || "");
const plainObject = (value) => value && typeof value === "object" && !Array.isArray(value);
export class OnboardingError extends Error {
  constructor(message, status = 400, code = "ONBOARDING_INVALID_REQUEST", details = {}) { super(message); this.status = status; this.code = code; this.details = details; }
}
const fail = (message, status, code, details) => { throw new OnboardingError(message, status, code, details); };
export async function onboardingAccount(req, roles = ["client", "rm", "supervisor"]) {
  const actor = await verifyToken(req);
  if (!actor) fail("Unauthorized", 401, "ONBOARDING_UNAUTHORIZED");
  if (!roles.includes(actor.role) || !validId(actor.id) || !validId(actor.companyId)) fail("Forbidden", 403, "ONBOARDING_FORBIDDEN");
  await connectToDatabase();
  const account = await User.findOne({ _id: actor.id, companyId: actor.companyId, role: actor.role, isActive: { $ne: false } }).select("_id role companyId fullName username email imPermissions").lean();
  if (!account) fail("Your account is unavailable.", 403, "ONBOARDING_FORBIDDEN");
  return { ...actor, fullName: account.fullName, username: account.username, email: account.email,
    imPermissions: normalizeImPermissions(account.imPermissions) };
}
export function onboardingScope(actor, profileId) {
  return { companyId: actor.companyId, ...(profileId ? { _id: profileId } : {}),
    ...(actor.role === "client" ? { userId: actor.id } : {}),
    ...(actor.role === "rm" ? { $or: [{ assignedToUserId: actor.id }, { sharedWithUserIds: actor.id }] } : {}),
  };
}
export function onboardingUploads(profile) {
  return (profile.documents?.uploads || []).filter((upload) => validId(id(upload.storageId)) && ["gridfs", "google-drive"].includes(upload.storageProvider || "gridfs")).map((upload) => ({
    id: id(upload.storageId), name: upload.originalName || upload.label || "Document", category: upload.category || "Other Documents",
    mimeType: upload.mimeType || "", sizeBytes: Number.isSafeInteger(upload.sizeBytes) ? upload.sizeBytes : null,
    uploadedAt: dateString(upload.uploadedAt), url: `/api/client-documents/file/${id(upload.storageId)}`,
  }));
}
export function serializeOnboarding(profile, { person = {}, assignedRm = null, client = false } = {}) {
  const forms = formsFromProfile(profile), uploads = onboardingUploads(profile);
  const status = effectiveClientStatus(profile);
  const formDocument = filledFormDocument(profile);
  if (formDocument) uploads.push(formDocument);
  const context = { uploads, isJoint: profile.accountHolders?.isJoint || isJointAnswers(forms["1"]?.answers) };
  const onboarding = deriveOnboardingState({ forms, ...context, status, onboarding: profile.onboarding });
  const revision = Number.isSafeInteger(profile.onboardingForms?.revision) ? profile.onboardingForms.revision : 0;
  const base = { success: true, profileId: id(profile._id), userId: id(profile.userId), companyId: id(profile.companyId), companyName: profile.companyName || "",
    fullName: person.fullName || person.username || "", username: person.username || "", createdAt: dateString(profile.createdAt),
    onboardingType: profile.onboardingType || "individual", status, assignedRm, onboarding, revision, isJoint: context.isJoint === true,
    isSubmitted: Boolean(profile.onboardingForms?.completedSnapshot?.submittedAt), canEditAnswers: clientOnboardingAnswersEditable(profile) };
  if (client && clientOnboardingBlocked(status)) return { ...base, ...blockedOnboardingResponse(status) };
  for (const definition of ONBOARDING_PHASES) {
    const saved = forms[String(definition.phase)];
    saved.sections = definition.sections.map((entry) => {
      const progress = onboarding.sections[String(definition.phase)][entry.index];
      return { ...progress, id: `${definition.phase}:${entry.index}`, missingFields: sectionValidation(definition.phase, entry.index, saved.answers, context).missingFields };
    });
    saved.completedAt = onboarding.completedSteps.includes(definition.phase) ? saved.completedAt : null;
    saved.currentSection = saved.sections.find((entry) => entry.status !== "completed")?.index ?? definition.sections.length - 1;
  }
  const dto = { ...base, forms, uploads };
  return { ...dto, phases: buildSavedSubmissions(dto) };
}
export async function readOnboarding(req) {
  const actor = await onboardingAccount(req);
  if (!hasImPermission(actor, "submittedInformation")) fail("Your Compliance Officer has disabled submitted information access.", 403, "IM_INFORMATION_ACCESS_DENIED");
  const params = new URL(req.url).searchParams, profileId = params.get("profileId");
  if (profileId && !validId(profileId)) fail("A valid client profile is required.", 400);
  if (params.get("list") === "1") {
    if (actor.role === "client") fail("Forbidden", 403, "ONBOARDING_FORBIDDEN");
    const profiles = await ClientProfile.find({ ...onboardingScope(actor), status: { $in: ["ongoing", "on_hold", "cancelled", "awaiting_verification", "im_verification", "compliance_verification", "completed"] } }).select("+onboardingForms -storagePlacement").sort({ createdAt: -1 }).lean();
    const people = profiles.length ? await User.find({ _id: { $in: profiles.map((profile) => profile.userId) }, companyId: actor.companyId, role: "client" }).select("_id fullName username").lean() : [];
    const byId = new Map(people.map((person) => [id(person._id), person]));
    return { success: true, clients: profiles.filter((profile) => byId.has(id(profile.userId))).map((profile) => {
      const { forms, uploads, phases, ...summary } = serializeOnboarding(profile, { person: byId.get(id(profile.userId)) });
      return { ...summary, phases: phases.map((phase) => ({ ...phase, sections: phase.sections.map(({ fields, ...entry }) => ({ ...entry, fields: [] })) })) };
    }) };
  }
  const profile = await ClientProfile.findOne(onboardingScope(actor, profileId)).select("+onboardingForms -storagePlacement").lean();
  if (!profile) fail("Client profile not found.", 404, "ONBOARDING_NOT_FOUND");
  const person = actor.role === "client" ? actor : await User.findOne({ _id: profile.userId, companyId: actor.companyId, role: "client" }).select("fullName username").lean();
  if (!person) fail("Client profile not found.", 404, "ONBOARDING_NOT_FOUND");
  const manager = profile.assignedToUserId ? await User.findOne({ _id: profile.assignedToUserId, companyId: profile.companyId, role: "rm", isActive: { $ne: false } }).select("fullName username email").lean() : null;
  const assignedRm = manager ? { name: manager.fullName || manager.username || "", email: manager.email || "" } : null;
  const result = serializeOnboarding(profile, { person, assignedRm, client: actor.role === "client" });
  // The information permission does not imply permission to read uploaded files.
  if (!hasImPermission(actor, "submittedDocuments")) {
    result.uploads = [];
    result.phases = result.phases.map((phase) => ({ ...phase,
      sections: phase.sections.map((section) => ({ ...section, fields: section.fields.filter((field) => !field.url) })) }));
  }
  return result;
}
export function validateOnboardingInput(body) {
  const keys = ["phase", "section", "answers", "revision", "completeSection", "completePhase"];
  if (!plainObject(body) || Object.keys(body).some((key) => !keys.includes(key))) fail("Only phase, subsection, answers, revision and completion flags may be submitted.", 400);
  if (!Number.isInteger(body.phase) || !Number.isInteger(body.section) || !getSectionDefinition(body.phase, body.section)) fail("Choose a valid phase and subsection.", 400);
  if (!Number.isSafeInteger(body.revision) || body.revision < 0) fail("A valid saved revision is required.", 400);
  if (!plainObject(body.answers)) fail("Answers must be an object.", 400);
  for (const key of ["completeSection", "completePhase"]) if (body[key] !== undefined && typeof body[key] !== "boolean") fail("Completion flags must be boolean values.", 400);
  const definition = getSectionDefinition(body.phase, body.section), allowed = new Map(definition.fields.map((entry) => [entry.name, entry]));
  const answers = {};
  for (const [name, value] of Object.entries(body.answers)) {
    const entry = allowed.get(name);
    if (!entry) fail("An answer does not belong to this subsection.", 400);
    if (entry.type === "checkbox" ? typeof value !== "boolean" : typeof value !== "string") fail("An answer has an invalid value type.", 400);
    if (typeof value === "string") {
      if (value.length > 5000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) fail("An answer is too long or contains invalid characters.", 400);
      if (entry.options && value && !entry.options.includes(value)) fail("Choose an available answer option.", 400);
      answers[name] = value.trim();
    } else answers[name] = value;
  }
  return { phase: body.phase, section: body.section, revision: body.revision, answers, completeSection: body.completeSection === true || body.completePhase === true, completePhase: body.completePhase === true };
}
function recordFromForms(forms, revision, now, snapshot = null) {
  return { schemaVersion: 1, revision, updatedAt: now, completedSnapshot: snapshot,
    phases: ONBOARDING_PHASES.map((definition) => {
      const saved = forms[String(definition.phase)];
      return { phase: definition.phase, answers: Object.entries(saved.answers).map(([name, value]) => ({ name, value })),
        sections: saved.sections.map(({ index, savedAt, completedAt }) => ({ index, savedAt, completedAt })), savedAt: saved.savedAt || null, completedAt: saved.completedAt || null };
    }),
  };
}
function submittedSnapshot(profile, forms, uploads, context, now) {
  return { schemaVersion: 1, submittedAt: now,
    phases: ONBOARDING_PHASES.map(({ phase, name, sections }) => ({ phase, name, answers: sections.flatMap((entry) => entry.fields)
      .filter((entry) => Object.hasOwn(forms[String(phase)].answers, entry.name) && isFieldApplicable(entry, forms[String(phase)].answers, context))
      .map((entry) => ({ name: entry.name, value: forms[String(phase)].answers[entry.name] })), completedAt: forms[String(phase)].completedAt })),
    documents: (profile.documents?.uploads || []).filter((entry) => uploads.some((upload) => upload.id === id(entry.storageId))).map((entry) => ({ storageId: id(entry.storageId), storageProvider: entry.storageProvider || "gridfs", storageConnectionId: id(entry.storageConnectionId) || null, driveFileId: entry.driveFileId || "", name: entry.originalName || entry.label || "Document", category: entry.category || "Other Documents", mimeType: entry.mimeType || "", sizeBytes: entry.sizeBytes ?? null, uploadedAt: dateString(entry.uploadedAt) })),
  };
}
function prepareSubmittedAmendment(profile, input, now) {
  if (!clientOnboardingAnswersEditable(profile)) { const blocked = blockedOnboardingResponse(effectiveClientStatus(profile));fail(blocked.error, 409, blocked.code); }
  const revision = profile.onboardingForms?.revision || 0;
  if (input.revision !== revision) fail("Your form changed in another window. Reload the latest saved answers.", 409, "ONBOARDING_CONFLICT", { revision });
  try { verificationSnapshot(profile); }
  catch { fail("The complete submitted form must be available before saving changes.", 409, "ONBOARDING_AMENDMENT_NOT_READY"); }
  const forms = structuredClone(formsFromProfile(profile)), saved = forms[String(input.phase)];
  if (!Object.entries(input.answers).some(([name, value]) => saved.answers[name] !== value)) return { unchanged: true };
  Object.assign(saved.answers, input.answers);
  const uploads = onboardingUploads(profile), context = { uploads, isJoint: isJointAnswers(forms["1"].answers) };
  for (const definition of ONBOARDING_PHASES) {
    const validation = phaseValidation(definition.phase, forms[String(definition.phase)].answers, context);
    if (!validation.valid) fail("Complete all applicable fields before saving changes to your submitted form.", 422, "ONBOARDING_INCOMPLETE", { ...validation, phase: definition.phase });
  }
  saved.savedAt = now;saved.completedAt = now;
  saved.sections[input.section].savedAt = now;saved.sections[input.section].completedAt = now;
  const onboarding = deriveOnboardingState({ forms, ...context });
  onboarding.submittedAt = now;
  return { amendment: true, record: recordFromForms(forms, revision + 1, now, submittedSnapshot(profile, forms, uploads, context, now)), onboarding, forms, uploads };
}
export function prepareOnboardingUpdate(profile, input, now = new Date().toISOString()) {
  if (profile.onboardingForms?.completedSnapshot?.submittedAt) return prepareSubmittedAmendment(profile, input, now);
  if (!clientOnboardingEditable(profile)) { const blocked = blockedOnboardingResponse(effectiveClientStatus(profile)); fail(blocked.error, 409, blocked.code); }
  if ((profile.onboardingType || "individual") !== "individual") fail("This onboarding form is unavailable for this account type.", 409, "ONBOARDING_TYPE_UNAVAILABLE");
  const currentRevision = Number.isSafeInteger(profile.onboardingForms?.revision) ? profile.onboardingForms.revision : 0;
  if (input.revision !== currentRevision) fail("Your form changed in another window. Reload the latest saved answers.", 409, "ONBOARDING_CONFLICT", { revision: currentRevision });
  const forms = structuredClone(formsFromProfile(profile));
  const uploads = onboardingUploads(profile);
  const context = { uploads, isJoint: profile.accountHolders?.isJoint || isJointAnswers(forms["1"].answers) };
  const before = deriveOnboardingState({ forms, ...context });
  if (input.phase > before.currentStep) fail("Complete the previous phase before continuing.", 409, "ONBOARDING_PHASE_LOCKED");
  const definition = getPhaseDefinition(input.phase), saved = forms[String(input.phase)];
  const firstIncomplete = before.sections[String(input.phase)].find((entry) => entry.status !== "completed")?.index ?? definition.sections.length - 1;
  if (input.section > firstIncomplete) fail("Complete the previous subsection before continuing.", 409, "ONBOARDING_SECTION_LOCKED");
  if (input.completePhase && input.section !== definition.sections.length - 1) fail("Complete each subsection before completing this phase.", 409, "ONBOARDING_SECTION_LOCKED");
  const changed = Object.entries(input.answers).some(([name, value]) => saved.answers[name] !== value);
  Object.assign(saved.answers, input.answers);
  if (changed) {
    for (const phase of ONBOARDING_PHASES) {
      if (phase.phase < input.phase) continue;
      const entry = forms[String(phase.phase)];
      entry.completedAt = null;
      for (const part of entry.sections) if (phase.phase > input.phase || part.index >= input.section) { part.completedAt = null; part.status = part.savedAt ? "draft" : "not_started"; }
    }
  }
  const part = saved.sections[input.section];
  part.savedAt = now; saved.savedAt = now;
  context.isJoint = isJointAnswers(forms["1"].answers, { isJoint: profile.accountHolders?.isJoint === true });
  if (input.completeSection) {
    for (const entry of getSectionDefinition(input.phase, input.section).fields) {
      if (entry.type === "checkbox" && entry.required === false && isFieldApplicable(entry, saved.answers, context) && !Object.hasOwn(saved.answers, entry.name)) saved.answers[entry.name] = false;
    }
    const validation = sectionValidation(input.phase, input.section, saved.answers, context);
    if (!validation.valid) fail("Complete all applicable fields in this subsection.", 422, "ONBOARDING_INCOMPLETE", validation);
    part.completedAt ||= now;
  }
  if (input.completePhase) {
    const validation = phaseValidation(input.phase, saved.answers, context);
    if (!validation.valid || saved.sections.some((entry) => !entry.completedAt)) fail("Complete every subsection and required field in this phase.", 422, "ONBOARDING_INCOMPLETE", validation);
    saved.completedAt ||= now;
  }
  let snapshot = null;
  if (input.phase === 6 && input.completePhase) {
    for (const definition of ONBOARDING_PHASES) {
      const validation = phaseValidation(definition.phase, forms[String(definition.phase)].answers, context);
      if (!forms[String(definition.phase)].completedAt || !validation.valid) fail("Review all phases before submitting the complete form.", 422, "ONBOARDING_INCOMPLETE", validation);
    }
    snapshot = submittedSnapshot(profile, forms, uploads, context, now);
  } else if (!changed) snapshot = profile.onboardingForms?.completedSnapshot || null;
  const onboarding = deriveOnboardingState({ forms, ...context });
  return { record: recordFromForms(forms, currentRevision + 1, now, snapshot), onboarding, forms, uploads };
}
function money(value, currency = "GBP") {
  const text = String(value || "").trim(), amount = Number(text.replace(/[^\d.]/g, ""));
  return { amount: Number.isFinite(amount) && amount >= 0 ? amount : 0, currency: (/\b([A-Z]{3})\b/i.exec(text)?.[1] || currency).toUpperCase() };
}
export function canonicalFormUpdates(forms) {
  const updates = {}, all = Object.assign({}, ...Object.values(forms).map((entry) => entry.answers || {}));
  const put = (name, path, transform = (value) => value) => { if (Object.hasOwn(all, name)) updates[path] = transform(all[name]); };
  for (const n of [1, 2]) {
    const prefix = `holder${n}`, path = `accountHolders.holder${n}`;
    for (const key of ["title", "forenames", "surname", "nationality", "email", "mobile"]) put(`${prefix}.${key}`, `${path}.${key}`);
    for (const [key, target] of [["address", "residentialAddress.line1"], ["postcode", "residentialAddress.postalCode"], ["country", "residentialAddress.country"], ["homeTel", "homeTelephone"], ["nino", "nationalInsuranceNumber"], ["domicile", "domiciledIn"], ["spouseName", "spouseName"], ["spouseTel", "spouseTel"]]) put(`${prefix}.${key}`, `${path}.${target}`);
    put(`${prefix}.dob`, `${path}.dateOfBirth`, (value) => value && !Number.isNaN(new Date(value).getTime()) ? new Date(value) : null);
    put(`${prefix}.civilStatus`, `${path}.civilStatus`, (value) => ({ Single: "single", Married: "married", Separated: "separated", Widowed: "widowed", "Civil Partnership": "civil_partnership" }[value] || ""));
    if ([1, 2].some((row) => all[`${prefix}.nci.nationality${row}`])) updates[`${path}.nationalClientIdentifiers`] = [1, 2].filter((row) => all[`${prefix}.nci.nationality${row}`]).map((row) => ({ nationality: all[`${prefix}.nci.nationality${row}`], identifier: all[`${prefix}.nci.nci${row}`] || "", isPrimary: all[`${prefix}.nci.primary${row}`] === true }));
    for (const [source, target] of [["isUsPerson", "isUSPerson"], ["bornInUs", "bornInUS"], ["greenCard", "isGreenCardHolder"], ["usResident", "stillResidentInUS"]]) put(`nonUs.${source}.h${n}`, `${path}.nonUSDeclaration.${target}`, (value) => value === "yes");
  }
  updates["accountHolders.isJoint"] = isJointAnswers(forms["1"].answers);
  for (const [source, target] of [["type", "serviceType"], ["baseCurrency", "baseCurrency"], ["subAccounts", "additionalSubAccountsNotes"], ["withdrawalFrequency", "withdrawalFrequency"]]) put(`investmentService.${source}`, `investmentServices.${target}`);
  put("investmentService.hasIncome", "investmentServices.hasIncomeRequirement", (value) => value === "yes");
  put("dailyNewsWrapUp", "externalAdvisers.dailyNewsWrapUp");
  if (Object.keys(all).some((name) => /^adviser[12]\./.test(name))) updates["externalAdvisers.advisers"] = [1, 2].filter((n) => all[`adviser${n}.fullName`]).map((n) => ({ fullName: all[`adviser${n}.fullName`], company: all[`adviser${n}.company`] || "", address: all[`adviser${n}.address`] || "", telephone: all[`adviser${n}.telephone`] || "", email: all[`adviser${n}.email`] || "", canDiscussWithCalyx: all[`adviser${n}.canDiscuss`] === "yes", canReceiveReports: all[`adviser${n}.canReceiveReports`] === "yes", receiveReportsNotes: all[`adviser${n}.reportsNotes`] || "" }));
  for (const key of ["employment", "inheritanceGift", "saleOfBusiness", "saleOfProperty", "other"]) for (const [who, target] of [["h1", "holder1"], ["h2", "holder2"], ["joint", "joint"]]) put(`sow.${key}.${who}`, `sourceOfWealth.${key}.${target}`, money);
  put("fp.purpose", "financialProfile.purposeOfPortfolio");
  for (const n of [1, 2]) put(`fp.employment.h${n}`, `financialProfile.employmentStatus.holder${n}`);
  put("fp.regulated", "financialProfile.regulatedOrLicensed.holder1", (value) => value === "yes");
  put("fp.regulatedDetails", "financialProfile.regulatedOrLicensed.details");
  put("fp.netWorth", "financialProfile.netWorth", money); put("fp.proposedValue", "financialProfile.proposedInvestment.value", money);
  put("fp.proposedPercent", "financialProfile.proposedInvestment.percentOfNetWorthBand"); put("fp.restrictions", "financialProfile.investmentRestrictions");
  const riskTargets = ["q1ExperienceYears", "q2TimeHorizon", "q3ReturnRange", "q4IfFalls20", "q5ImpactIfDown", "q6LiquidityPreference"];
  for (let index = 0; index < 6; index += 1) put(`risk.q${index + 1}`, `riskProfile.questionnaire.${riskTargets[index]}`);
  put("risk.proceedRecommended", "riskProfile.proceedWithRecommended", (value) => value === "yes");
  put("risk.proceedRecommended", "riskProfile.overrideProfile.wantsOverride", (value) => value === "no"); put("risk.overrideProfile", "riskProfile.overrideProfile.chosenProfile");
  const questions = getSectionDefinition(4, 0).fields;
  const score = questions.every((entry) => entry.options.includes(all[entry.name])) ? questions.reduce((total, entry) => total + entry.options.indexOf(all[entry.name]) + 1, 0) : 0;
  updates["riskProfile.calculatedScore"] = score;
  updates["riskProfile.calculatedProfile"] = score ? score <= 10 ? "conservative" : score <= 15 ? "balanced" : score <= 20 ? "steady_growth" : "equity" : "";
  put("docs.passport", "documents.passportUploaded"); put("docs.utilityBill", "documents.utilityBillUploaded"); put("docs.notes", "documents.otherDocsNotes");
  return updates;
}
async function verifyFinalDocuments(profile) {
  try {
    await Promise.all((profile.documents?.uploads || []).map(async (upload) => {
      const metadata = await getDocumentProvider(upload, { companyId: id(profile.companyId) }).getMetadata();
      if (id(metadata.companyId) !== id(profile.companyId) || id(metadata.clientId) !== id(profile.userId)
        || id(metadata.profileId) !== id(profile._id) || id(metadata.storageId) !== id(upload.storageId)
        || !Number.isSafeInteger(metadata.sizeBytes) || metadata.sizeBytes <= 0
        || (upload.storageProvider === "google-drive" && (id(metadata.storageConnectionId) !== id(upload.storageConnectionId)
          || ![upload.driveFolderId, upload.pendingDriveFolderId].filter(Boolean).includes(metadata.folderId)))) {
        throw new Error("Unverified uploaded document");
      }
    }));
  } catch {
    fail("Your uploaded documents could not be verified. Refresh the document list or contact your Investment Manager.", 503, "ONBOARDING_DOCUMENTS_UNAVAILABLE");
  }
}
export async function saveOnboarding(req, body) {
  const actor = await onboardingAccount(req, ["client"]), input = validateOnboardingInput(body);
  const profile = await ClientProfile.findOne(onboardingScope(actor)).select("+onboardingForms +onboardingVerification +onboardingImVerification +onboardingReportEvents +internalNotificationEvents -storagePlacement").lean();
  if (!profile) fail("Client profile not found.", 404, "ONBOARDING_NOT_FOUND");
  let prepared;
  try { prepared = prepareOnboardingUpdate(profile, input); }
  catch (error) { if (error.code === "ONBOARDING_CONFLICT") error.details.current = serializeOnboarding(profile, { person: actor, client: true }); throw error; }
  if (prepared.unchanged) {
    try { await synchronizeFilledOnboardingPdfCurrent({ profile }); }
    catch (error) { if (error instanceof FilledPdfError) fail(error.message, error.status, error.code);throw error; }
    const manager = profile.assignedToUserId ? await User.findOne({ _id: profile.assignedToUserId, companyId: profile.companyId, role: "rm", isActive: { $ne: false } }).select("fullName username email").lean() : null;
    return serializeOnboarding(profile, { person: actor, client: true, assignedRm: manager });
  }
  const finalSubmission = prepared.amendment || (input.phase === 6 && input.completePhase);
  if (finalSubmission) {
    await verifyFinalDocuments(profile);
    let descriptor;
    try { descriptor = await prepareFilledOnboardingPdf({ profile, snapshot: prepared.record.completedSnapshot, person: actor }); }
    catch (error) {
      if (error instanceof FilledPdfError || error instanceof FilledPdfBrandingError) fail(error.message, error.status, error.code);
      throw error;
    }
    prepared.record.completedSnapshot.filledFormDocument = descriptor;
  }
  const filter = { _id: profile._id, companyId: actor.companyId, userId: actor.id, status: prepared.amendment ? profile.status : "ongoing", onboardingType: profile.onboardingType || { $exists: false },
    ...(input.revision ? { "onboardingForms.revision": input.revision } : { $or: [{ "onboardingForms.revision": 0 }, { "onboardingForms.revision": { $exists: false } }] }),
  };
  // Final completion must still reference the very uploads validated above if
  // a concurrent upload replacement/deletion changes the document collection.
  if (finalSubmission) filter["documents.uploads"] = profile.documents?.uploads || [];
  if (prepared.amendment) {
    filter["onboardingForms.completedSnapshot"] = profile.onboardingForms.completedSnapshot;
    filter.onboardingVerification = profile.onboardingVerification || null;
    filter.onboardingImVerification = profile.onboardingImVerification || null;
  }
  let phaseEvents;
  try { phaseEvents = phaseCompletionEvents(profile, prepared, actor); }
  catch (error) {
    if (error.code === "ONBOARDING_REPORT_HISTORY_FULL") fail(error.message, error.status, error.code);
    throw error;
  }
  if (phaseEvents.length) {
    const completionManager = profile.assignedToUserId ? await User.findOne({ _id: profile.assignedToUserId, companyId: profile.companyId, role: "rm" }).select("fullName username").lean() : null;
    for (const event of phaseEvents) event.managerName = completionManager?.fullName || completionManager?.username || "";
    filter.assignedToUserId = profile.assignedToUserId;
  }
  const notificationEvents = [];
  const notify = (type, details) => {
    const event = createInternalNotificationEvent({ type, actor, recipientId: profile.assignedToUserId,
      clientName: actor.fullName || actor.username || "", details });
    if (event) notificationEvents.push(event);
  };
  const previousSection = formsFromProfile(profile)[String(input.phase)].sections[input.section];
  if (!prepared.amendment && input.completeSection && !previousSection.completedAt) {
    notify("subsection_completed", { phase: input.phase, phaseName: getPhaseDefinition(input.phase).name,
      section: input.section, sectionTitle: getSectionDefinition(input.phase, input.section).title });
  }
  if (finalSubmission) notify(prepared.amendment ? "onboarding_amended" : "onboarding_submitted", {
    revision: prepared.record.revision, ...(prepared.amendment ? { phase: input.phase, phaseName: getPhaseDefinition(input.phase).name,
      section: input.section, sectionTitle: getSectionDefinition(input.phase, input.section).title } : {}),
  });
  if (notificationEvents.length) {
    try { assertInternalNotificationCapacity(profile.internalNotificationEvents || [], notificationEvents); }
    catch (error) { fail(error.message, error.status, error.code); }
    filter.assignedToUserId = profile.assignedToUserId;
    // Notification events are append-only. Match the observed length so a
    // simultaneous producer cannot overrun the checked byte/count capacity.
    const count = profile.internalNotificationEvents?.length || 0;
    filter[`internalNotificationEvents.${count}`] = { $exists: false };
    if (count) filter[`internalNotificationEvents.${count - 1}`] = { $exists: true };
  }
  const historyPush = {
    ...(phaseEvents.length ? { onboardingReportEvents: { $each: phaseEvents } } : {}),
    ...(notificationEvents.length ? { internalNotificationEvents: { $each: notificationEvents } } : {}),
    ...(prepared.amendment && profile.onboardingVerification?.reportId ? { onboardingVerificationHistory: profile.onboardingVerification } : {}),
    ...(prepared.amendment && profile.onboardingImVerification ? { onboardingImVerificationHistory: profile.onboardingImVerification } : {}),
  };
  const write = () => ClientProfile.findOneAndUpdate(filter, { $set: {
    onboardingForms: prepared.record, ...Object.fromEntries(Object.entries(prepared.onboarding).map(([key, value]) => [`onboarding.${key}`, value])),
    ...(finalSubmission ? { status: "im_verification" } : {}),
    ...(prepared.amendment ? { onboardingVerification: null, onboardingImVerification: null, "onboarding.approvedAt": null } : {}),
    ...canonicalFormUpdates(prepared.forms), updatedByUserId: actor.id, updatedByNameSnapshot: actor.fullName || actor.username || "",
  }, ...(Object.keys(historyPush).length ? { $push: historyPush } : {}) }, { new: true, runValidators: true }).select("+onboardingForms -storagePlacement").lean();
  let updated;
  try {
    updated = finalSubmission ? await commitFilledOnboardingPdf({ profile, document: prepared.record.completedSnapshot.filledFormDocument,
      commit: write, isCommitted: (current) => current.onboardingForms?.revision === prepared.record.revision
        && id(current.onboardingForms.completedSnapshot?.filledFormDocument?.id) === id(prepared.record.completedSnapshot.filledFormDocument.id),
    }) : await write();
  } catch (error) { if (error instanceof FilledPdfError) fail(error.message, error.status, error.code);throw error; }
  if (!updated) {
    const current = await ClientProfile.findOne(onboardingScope(actor)).select("+onboardingForms -storagePlacement").lean();
    if (current && !clientOnboardingAnswersEditable(current)) { const blocked = blockedOnboardingResponse(current.status); fail(blocked.error, 409, blocked.code); }
    fail("Your form changed in another window. Reload the latest saved answers.", 409, "ONBOARDING_CONFLICT", { revision: current?.onboardingForms?.revision ?? 0, ...(current ? { current: serializeOnboarding(current, { person: actor, client: true }) } : {}) });
  }
  const manager = updated.assignedToUserId ? await User.findOne({ _id: updated.assignedToUserId, companyId: updated.companyId, role: "rm", isActive: { $ne: false } }).select("fullName username email").lean() : null;
  return serializeOnboarding(updated, { person: actor, client: true, assignedRm: manager ? { name: manager.fullName || manager.username || "", email: manager.email || "" } : null });
}

import mongoose from "mongoose";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { documentFilename, documentRange, documentSession } from "@/lib/documentStorage";
import { documentReadScope } from "@/lib/documentAccess";
import { hasImPermission } from "@/lib/imAccess";
import { getDocumentProvider } from "@/lib/storage/documentProvider";
import { safeStorageError } from "@/lib/storage/googleDriveStorage";
import { synchronizeClientDocumentPlacement } from "@/lib/storage/documentPlacement";
import ClientProfile from "@/models/ClientProfile";
import StorageCleanup from "@/models/StorageCleanup";
import { clientOnboardingBlocked, clientOnboardingEditable, blockedOnboardingResponse } from "@/lib/clientOnboardingAccess";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const INLINE_TYPES = new Set(["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp", "text/plain"]);
const validId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
const json = (body, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

async function authorizedDocument(req, params, roles) {
  const session = await documentSession(req, roles);
  if (session.error) return { response: json({ error: session.error }, session.status) };
  if (!validId(params?.id)) return { response: json({ error: "Invalid document ID." }, 400) };
  const { user } = session;
  await connectToDatabase();
  const scope = await documentReadScope(user);
  if (!scope) return { response: json({ error: "Your account is unavailable." }, 403) };
  const currentUser = { ...user, imPermissions: scope.imPermissions };
  if (new URL(req.url).searchParams.get("download") === "1" && !hasImPermission(currentUser, "downloadData")) {
    return { response: json({ error: "Your Compliance Officer has disabled data downloads.", code: "IM_DOWNLOAD_ACCESS_DENIED" }, 403) };
  }
  const storageId = new mongoose.Types.ObjectId(params.id);
  const profile = await ClientProfile.findOne({
    companyId: scope.companyFilter, "documents.uploads.storageId": storageId,
    ...(user.role === "client" ? { userId: user.id } : {}),
    ...(user.role === "rm" ? { $or: [{ assignedToUserId: user.id }, { sharedWithUserIds: user.id }] } : {}),
  }).select("_id companyId userId status documents.uploads onboardingForms.completedSnapshot.submittedAt").lean();
  const upload = profile?.documents?.uploads?.find((entry) => String(entry.storageId) === String(storageId));
  if (!profile || !upload) return { response: json({ error: "Document not found." }, 404) };
  if (user.role === "client" && clientOnboardingBlocked(profile.status)) return { response: json(blockedOnboardingResponse(profile.status), 409) };
  return { user: currentUser, profile, upload, storageId };
}

async function serve(req, { params }, head = false) {
  try {
    const resolved = await authorizedDocument(req, params, ["client", "supervisor", "rm"]);
    if (resolved.response) return resolved.response;
    const { user, profile, upload, storageId } = resolved;
    const provider = getDocumentProvider(upload, { companyId: String(profile.companyId) });
    const file = await provider.getMetadata();
    // Both the persisted relationship and the provider metadata must authorize the read.
    if (String(file.companyId) !== String(profile.companyId) || String(file.clientId) !== String(profile.userId)
      || String(file.profileId) !== String(profile._id) || String(file.storageId) !== String(storageId)
      || (upload.storageProvider === "google-drive" && (String(file.storageConnectionId) !== String(upload.storageConnectionId)
        || ![upload.driveFolderId, upload.pendingDriveFolderId].filter(Boolean).includes(file.folderId)))) {
      return json({ error: "Document not found." }, 404);
    }
    if (!Number.isSafeInteger(file.sizeBytes) || file.sizeBytes <= 0) return json({ error: "Document is unavailable." }, 404);
    const range = documentRange(req.headers.get("range"), file.sizeBytes);
    if (!range) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${file.sizeBytes}`, "Cache-Control": "private, no-store" } });
    const inline = INLINE_TYPES.has(file.mimeType) && new URL(req.url).searchParams.get("download") !== "1";
    if (!inline && !hasImPermission(user, "downloadData")) {
      return json({ error: "Your Compliance Officer has disabled data downloads.", code: "IM_DOWNLOAD_ACCESS_DENIED" }, 403);
    }
    const filename = documentFilename(file.name) || "document";
    const headers = {
      "Content-Type": INLINE_TYPES.has(file.mimeType) ? file.mimeType : "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="document"; filename*=UTF-8''${encodeURIComponent(filename).replace(/'/g, "%27")}`,
      "Cache-Control": "private, no-store", "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "SAMEORIGIN", "Referrer-Policy": "no-referrer", "Cross-Origin-Resource-Policy": "same-origin",
    };
    // Large full downloads remain streaming responses, rather than buffered Vercel payloads.
    if (head || range.partial || file.sizeBytes <= 3 * 1024 * 1024) headers["Content-Length"] = String(range.end - range.start + 1);
    if (range.partial) headers["Content-Range"] = `bytes ${range.start}-${range.end}/${file.sizeBytes}`;
    const body = head ? null : Readable.toWeb(await provider.openReadStream({ start: range.start, end: range.end }));
    return new Response(body, { status: range.partial ? 206 : 200, headers });
  } catch (error) {
    const failure = safeStorageError(error);
    console.error("Document read failed:", failure.code);
    return json({ error: failure.message, code: failure.code }, failure.status);
  }
}

export function GET(req, context) { return serve(req, context); }
export function HEAD(req, context) { return serve(req, context, true); }

// Explicit API only: no new delete controls or changes to existing review screens.
export async function DELETE(req, { params }) {
  try {
    const resolved = await authorizedDocument(req, params, ["client"]);
    if (resolved.response) return resolved.response;
    const { user, profile, upload, storageId } = resolved;
    if (!clientOnboardingEditable(profile)) return json({ error: "Document changes are available while your onboarding is in progress.", code: "ONBOARDING_PAUSED" }, 409);
    if (upload.storageProvider !== "google-drive") return json({ error: "Legacy documents are preserved and cannot be deleted through this endpoint." }, 409);
    if (!validId(String(upload.storageConnectionId || ""))) return json({ error: "This document's company storage reference must be verified before deletion.", code: "STORAGE_REFERENCE_UNBOUND" }, 503);
    await StorageCleanup.init();
    const key = `google-drive:${upload.storageConnectionId}:${upload.driveFileId}`;
    await StorageCleanup.findOneAndUpdate({ key }, { $setOnInsert: {
      key, driveFileId: upload.driveFileId, storageConnectionId: upload.storageConnectionId, companyId: profile.companyId, clientId: user.id,
      profileId: profile._id, storageId, reason: "deleted", status: "pending",
    } }, { upsert: true, new: true });
    const updated = await ClientProfile.findOneAndUpdate({
      _id: profile._id, companyId: user.companyId, userId: user.id, status: "ongoing", "onboardingForms.completedSnapshot.submittedAt": null,
      "documents.uploads": { $elemMatch: { storageId, driveFileId: upload.driveFileId, version: upload.version || 1 } },
    }, { $pull: { "documents.uploads": { storageId } }, $push: { "documents.history": { ...upload, deletedAt: new Date(), deletedBy: user.id } },
      $set: { "documents.driveLayoutPending": true } }, { new: true, runValidators: true }).select("_id").lean();
    if (!updated) return json({ error: "Your document changed. Refresh and try again." }, 409);
    let cleanupPending = true;
    try {
      await getDocumentProvider(upload, { companyId: String(profile.companyId) }).delete();
      await StorageCleanup.updateOne({ key }, { $set: { status: "completed", completedAt: new Date(), purgeAt: new Date(Date.now() + 7 * 86400000) } });
      cleanupPending = false;
    } catch (error) {
      await StorageCleanup.updateOne({ key }, { $set: { errorCode: safeStorageError(error).code } }).catch(() => {});
    }
    try {
      const placement = await synchronizeClientDocumentPlacement(String(profile._id));
      cleanupPending = cleanupPending || Boolean(placement?.failed || placement?.deferred);
    } catch { cleanupPending = true; }
    return json({ success: true, cleanupPending });
  } catch (error) {
    const failure = safeStorageError(error);
    console.error("Document deletion failed:", failure.code);
    return json({ error: failure.message, code: failure.code }, failure.status);
  }
}

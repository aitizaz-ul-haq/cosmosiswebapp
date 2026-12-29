import { NextResponse } from "next/server";
import { documentSession } from "@/lib/documentStorage";
import { DOCUMENT_UPLOAD_HELP } from "@/lib/documentUploadRules";
import { DocumentUploadError, MAX_UPLOAD_CHUNK_BYTES, documentUploadFailure, initializeDocumentUpload, readUploadBody, uploadSmallDocument } from "@/lib/documentUploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req) {
  const session = await documentSession(req, ["client"]);
  if (session.error) return NextResponse.json({ error: session.error }, { status: session.status });
  try {
    const contentType = req.headers.get("content-type") || "";
    let data;
    if (/^application\/json(?:;|$)/i.test(contentType)) {
      const bytes = await readUploadBody(req, 16 * 1024);
      let input;
      try { input = JSON.parse(bytes.toString("utf8")); }
      catch { throw new DocumentUploadError("Choose a valid document to upload."); }
      data = await initializeDocumentUpload(session.user, input);
    } else if (/^multipart\/form-data(?:;|$)/i.test(contentType)) {
      // Keep the existing small-file transport compatible. Large files use the
      // resumable JSON/chunk protocol; no incoming request exceeds Vercel limits.
      const bytes = await readUploadBody(req, MAX_UPLOAD_CHUNK_BYTES + 64 * 1024);
      let form;
      try { form = await new Response(bytes, { headers: { "Content-Type": contentType } }).formData(); }
      catch { throw new DocumentUploadError("Choose a document to upload."); }
      const files = form.getAll("file");
      const file = files[0];
      if (files.length !== 1 || !file || typeof file.arrayBuffer !== "function" || typeof file.name !== "string") throw new DocumentUploadError("Upload one document per request.");
      if (file.size > MAX_UPLOAD_CHUNK_BYTES) throw new DocumentUploadError(`Please choose the file again to resume its upload. ${DOCUMENT_UPLOAD_HELP}`, 413, "UPLOAD_CHUNK_TOO_LARGE");
      data = await uploadSmallDocument(session.user, { bytes: Buffer.from(await file.arrayBuffer()), name: file.name,
        uploadId: form.get("uploadId") ?? undefined, category: form.get("category") || undefined,
        replaceStorageId: form.get("replaceStorageId") || undefined });
    } else {
      throw new DocumentUploadError("Choose a document to upload.", 415);
    }
    return NextResponse.json(data, { status: data.complete ? 201 : 200, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const failure = documentUploadFailure(error);
    return NextResponse.json(failure.body, { status: failure.status, headers: { "Cache-Control": "private, no-store" } });
  }
}

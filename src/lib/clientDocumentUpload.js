// Browser transport only. Drive URLs, credentials and OAuth tokens never enter
// this module; every operation uses the signed-in application's protected API.
export const CLIENT_DOCUMENT_CHUNK_BYTES = 3 * 1024 * 1024;
const UPLOAD_STOPPED = Symbol("upload-stopped");

async function uploadRequest(url, options, { signal, shouldContinue }) {
  if (!shouldContinue()) return UPLOAD_STOPPED;
  try {
    const response = await fetch(url, { credentials: "include", cache: "no-store", ...options, signal });
    const data = await response.json().catch(() => ({}));
    if (!shouldContinue()) return UPLOAD_STOPPED;
    if (!response.ok) {
      const error = new Error(data.error || "Unable to upload this document. Please try again.");
      Object.assign(error, { status: response.status, code: data.code, retryable: data.retryable, nextOffset: data.nextOffset });
      throw error;
    }
    return data;
  } catch (error) {
    if (!shouldContinue()) return UPLOAD_STOPPED;
    throw error;
  }
}

function completeUpload(data) {
  if (!Array.isArray(data?.documents)) throw new Error("Unable to upload this document. Please try again.");
  return data;
}

function offsetOf(data, fileSize) {
  if (!Number.isSafeInteger(data?.nextOffset) || data.nextOffset < 0 || data.nextOffset > fileSize) {
    throw new Error("Unable to upload this document. Please try again.");
  }
  return data.nextOffset;
}

// A stopped owner returns null after the in-flight request settles; no later
// request starts. Optional AbortSignals remain available to other callers.
export async function uploadClientDocument(file, { uploadId, signal, category = "Other Documents", shouldContinue = () => true }) {
  if (!shouldContinue()) return null;
  const transport = { signal, shouldContinue };
  if (file.size <= CLIENT_DOCUMENT_CHUNK_BYTES) {
    const body = new FormData();
    body.append("file", file);
    body.append("uploadId", uploadId);
    body.append("category", category);
    const data = await uploadRequest("/api/client-documents/upload", { method: "POST", body }, transport);
    return data === UPLOAD_STOPPED ? null : completeUpload(data);
  }
  const bytes = await file.arrayBuffer();
  if (!shouldContinue()) return null;
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  if (!shouldContinue()) return null;
  if (signal?.aborted) throw new DOMException("Upload interrupted.", "AbortError");
  const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  let data = await uploadRequest("/api/client-documents/upload", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ uploadId, name: file.name, sizeBytes: file.size, sha256, category }) }, transport);
  if (data === UPLOAD_STOPPED) return null;
  if (data.complete) return completeUpload(data);
  if (typeof data.uploadSessionId !== "string" || !/^[a-f\d]{24}$/i.test(data.uploadSessionId)) throw new Error("Unable to upload this document. Please try again.");
  const url = `/api/client-documents/upload/${data.uploadSessionId}`;
  let offset = offsetOf(data, file.size);
  let stalls = 0;
  while (offset < file.size) {
    const end = Math.min(offset + CLIENT_DOCUMENT_CHUNK_BYTES, file.size);
    const previousOffset = offset;
    try {
      data = await uploadRequest(url, { method: "PUT", headers: { "Content-Type": "application/octet-stream", "Content-Range": `bytes ${offset}-${end - 1}/${file.size}` },
        body: file.slice(offset, end) }, transport);
    } catch (error) {
      if (error.name === "AbortError" || signal?.aborted) throw error;
      if (error.code === "UPLOAD_OFFSET" && Number.isSafeInteger(error.nextOffset)) data = { nextOffset: error.nextOffset };
      else if (error instanceof TypeError || error.retryable) {
        // A response can be lost after Drive accepted the chunk. Ask the app for
        // its authoritative offset rather than sending the same bytes blindly.
        data = await uploadRequest(url, { method: "GET" }, transport);
      } else throw error;
    }
    if (data === UPLOAD_STOPPED) return null;
    if (data.complete) return completeUpload(data);
    offset = offsetOf(data, file.size);
    stalls = offset <= previousOffset ? stalls + 1 : 0;
    if (stalls > 2) throw new Error("Unable to upload this document. Please try again.");
  }
  data = await uploadRequest(url, { method: "GET" }, transport);
  if (data === UPLOAD_STOPPED) return null;
  if (!data.complete) throw new Error("Unable to upload this document. Please try again.");
  return completeUpload(data);
}

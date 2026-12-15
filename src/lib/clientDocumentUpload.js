// Browser transport only. Drive URLs, credentials and OAuth tokens never enter
// this module; every operation uses the signed-in application's protected API.
export const CLIENT_DOCUMENT_CHUNK_BYTES = 3 * 1024 * 1024;

async function uploadRequest(url, options, signal) {
  const response = await fetch(url, { credentials: "include", cache: "no-store", ...options, signal });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "Unable to upload this document. Please try again.");
    Object.assign(error, { status: response.status, code: data.code, retryable: data.retryable, nextOffset: data.nextOffset });
    throw error;
  }
  return data;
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

export async function uploadClientDocument(file, { uploadId, signal, category = "Other Documents" }) {
  if (file.size <= CLIENT_DOCUMENT_CHUNK_BYTES) {
    const body = new FormData();
    body.append("file", file);
    body.append("uploadId", uploadId);
    body.append("category", category);
    return completeUpload(await uploadRequest("/api/client-documents/upload", { method: "POST", body }, signal));
  }
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  if (signal?.aborted) throw new DOMException("Upload interrupted.", "AbortError");
  const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  let data = await uploadRequest("/api/client-documents/upload", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ uploadId, name: file.name, sizeBytes: file.size, sha256, category }) }, signal);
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
        body: file.slice(offset, end) }, signal);
    } catch (error) {
      if (error.name === "AbortError" || signal?.aborted) throw error;
      if (error.code === "UPLOAD_OFFSET" && Number.isSafeInteger(error.nextOffset)) data = { nextOffset: error.nextOffset };
      else if (error instanceof TypeError || error.retryable) {
        // A response can be lost after Drive accepted the chunk. Ask the app for
        // its authoritative offset rather than sending the same bytes blindly.
        data = await uploadRequest(url, { method: "GET" }, signal);
      } else throw error;
    }
    if (data.complete) return completeUpload(data);
    offset = offsetOf(data, file.size);
    stalls = offset <= previousOffset ? stalls + 1 : 0;
    if (stalls > 2) throw new Error("Unable to upload this document. Please try again.");
  }
  data = await uploadRequest(url, { method: "GET" }, signal);
  if (!data.complete) throw new Error("Unable to upload this document. Please try again.");
  return completeUpload(data);
}

import { NextResponse } from "next/server";
import { documentSession } from "@/lib/documentStorage";
import { cancelDocumentUpload, documentUploadFailure, getDocumentUploadStatus, parseUploadRange, readUploadBody, receiveDocumentChunk } from "@/lib/documentUploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function respond(req, context, action) {
  const session = await documentSession(req, ["client"]);
  if (session.error) return NextResponse.json({ error: session.error }, { status: session.status });
  try {
    const { id } = context.params;
    let data;
    if (action === "chunk") {
      const bytes = await readUploadBody(req);
      data = await receiveDocumentChunk(session.user, id, { bytes, ...parseUploadRange(req.headers.get("content-range"), bytes.length) });
    } else if (action === "cancel") data = await cancelDocumentUpload(session.user, id);
    else data = await getDocumentUploadStatus(session.user, id);
    return NextResponse.json(data, { status: action === "chunk" && data.complete ? 201 : 200, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const failure = documentUploadFailure(error);
    return NextResponse.json(failure.body, { status: failure.status, headers: { "Cache-Control": "private, no-store" } });
  }
}

export function GET(req, context) { return respond(req, context, "status"); }
export function PUT(req, context) { return respond(req, context, "chunk"); }
export function DELETE(req, context) { return respond(req, context, "cancel"); }

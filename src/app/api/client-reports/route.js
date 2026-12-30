import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { verifyToken } from "@/lib/auth";
import {
  clientReportScope, clientReportSnapshot, isClientReportObjectId,
  sameClientReportRequest, serializeClientReport, serializeReportClient, validateClientReportInput,
} from "@/lib/clientReports";
import ClientProfile from "@/models/ClientProfile";
import ClientReport from "@/models/ClientReport";
import User from "@/models/User";

export const dynamic = "force-dynamic";
const PROFILE_FIELDS = "_id userId companyId assignedToUserId onboardingType status onboarding +onboardingForms documents.uploads accountHolders.isJoint";
const REPORT_FIELDS = "_id profileId createdAt authorId authorName clientName remarks onboardingType progress phases";
const json = (body, status = 200) => NextResponse.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
});

async function authorize(req, write = false) {
  const user = await verifyToken(req);
  if (!user) return { response: json({ error: "Unauthorized" }, 401) };
  if (!(write ? user.role === "rm" : ["rm", "supervisor"].includes(user.role))
    || !isClientReportObjectId(user.id) || !isClientReportObjectId(user.companyId)) {
    return { response: json({ error: "Forbidden" }, 403) };
  }
  return { user: { id: user.id.toLowerCase(), companyId: user.companyId.toLowerCase(), role: user.role } };
}

function failure(error) {
  console.error("Client report request failed:", error?.name || "Unknown error");
  return json({ error: "Unable to save or load client reports. Please try again." }, 500);
}

async function peopleFor(profiles, companyId) {
  const ids = [...new Set(profiles.flatMap((profile) => [profile.userId, profile.assignedToUserId]).filter(Boolean).map(String))];
  const people = ids.length ? await User.find({
    _id: { $in: ids }, companyId, role: { $in: ["client", "rm"] },
  }).select("_id fullName username email role isActive").lean() : [];
  return new Map(people.map((person) => [String(person._id), person]));
}

async function reportAuthorEmails(reports, companyId) {
  const ids = [...new Set(reports.map((report) => report.authorId).filter(Boolean).map(String))];
  const authors = ids.length ? await User.find({
    _id: { $in: ids }, companyId, role: "rm", isActive: { $ne: false },
  }).select("_id email").lean() : [];
  return new Map(authors.map((author) => [String(author._id), author.email || ""]));
}

async function complianceOfficerEmails(companyId) {
  const officers = await User.find({ companyId, role: "supervisor", isActive: { $ne: false } })
    .select("email").lean();
  const emails = officers.map((officer) => typeof officer.email === "string" ? officer.email.trim() : "").filter(Boolean);
  return [...new Map(emails.map((email) => [email.toLowerCase(), email])).values()];
}

async function summariesFor(profiles, companyId) {
  if (!profiles.length) return new Map();
  const summaries = await ClientReport.aggregate([
    { $match: { companyId: new mongoose.Types.ObjectId(companyId), profileId: { $in: profiles.map((profile) => profile._id) } } },
    { $group: { _id: "$profileId", reportCount: { $sum: 1 }, latestReportAt: { $max: "$createdAt" } } },
  ]);
  return new Map(summaries.map((summary) => [String(summary._id), summary]));
}

export async function GET(req) {
  const auth = await authorize(req);
  if (auth.response) return auth.response;
  const params = new URL(req.url).searchParams;
  const profileId = params.get("profileId");
  const latest = params.get("latest");
  if ((params.has("profileId") && !isClientReportObjectId(profileId))
    || (latest !== null && !["true", "false"].includes(latest))
    || (latest !== null && !profileId)) {
    return json({ error: "A valid client and report query are required." }, 400);
  }
  try {
    await connectToDatabase();
    if (profileId) {
      // Resolve access to the current client before reading any of its history.
      const profile = await ClientProfile.findOne(clientReportScope(auth.user, profileId.toLowerCase()))
        .select(PROFILE_FIELDS).lean();
      if (!profile) return json({ error: "This client is unavailable." }, 404);
      const query = ClientReport.find({ companyId: auth.user.companyId, profileId: profile._id })
        .select(REPORT_FIELDS).sort({ createdAt: -1, _id: -1 });
      if (latest === "true") query.limit(1);
      const [reports, people, summaries, officerEmails] = await Promise.all([
        query.lean(), peopleFor([profile], auth.user.companyId), summariesFor([profile], auth.user.companyId),
        auth.user.role === "rm" ? complianceOfficerEmails(auth.user.companyId) : [],
      ]);
      // Contact the report's author even after the client is assigned to another manager.
      const authorEmails = await reportAuthorEmails(reports, auth.user.companyId);
      return json({
        client: serializeReportClient(profile, people, summaries.get(String(profile._id))),
        reports: reports.map((report) => serializeClientReport(report, authorEmails.get(String(report.authorId)))), serverTime: new Date().toISOString(),
        ...(auth.user.role === "rm" ? { complianceOfficerEmails: officerEmails } : {}),
      });
    }
    // Completed clients leave operational lists; their scoped history stays readable above.
    const profiles = await ClientProfile.find(clientReportScope(auth.user))
      .select(PROFILE_FIELDS).sort({ createdAt: -1, _id: -1 }).lean();
    const [people, summaries] = await Promise.all([
      peopleFor(profiles, auth.user.companyId), summariesFor(profiles, auth.user.companyId),
    ]);
    return json({
      clients: profiles.map((profile) => serializeReportClient(profile, people, summaries.get(String(profile._id)))),
      serverTime: new Date().toISOString(),
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(req) {
  const auth = await authorize(req, true);
  if (auth.response) return auth.response;
  const input = validateClientReportInput(await req.json().catch(() => null));
  if (input.error) return json({ error: input.error }, 400);
  const value = input.value;
  try {
    await connectToDatabase();
    const profile = await ClientProfile.findOne(clientReportScope(auth.user, value.profileId))
      .select(PROFILE_FIELDS).lean();
    if (!profile) return json({ error: "This client is unavailable." }, 404);
    const requestScope = { companyId: auth.user.companyId, authorId: auth.user.id, requestId: value.requestId };
    const existing = await ClientReport.findOne(requestScope).select(REPORT_FIELDS).lean();
    if (existing) {
      if (!sameClientReportRequest(existing, value)) return json({ error: "This request ID was already used for a different report." }, 409);
      const authorEmails = await reportAuthorEmails([existing], auth.user.companyId);
      return json({ report: serializeClientReport(existing, authorEmails.get(String(existing.authorId))), serverTime: new Date().toISOString() });
    }
    const author = await User.findOne({
      _id: auth.user.id, companyId: auth.user.companyId, role: "rm", isActive: { $ne: false },
    }).select("fullName username email").lean();
    if (!author) return json({ error: "Forbidden" }, 403);
    const people = await peopleFor([profile], auth.user.companyId);
    const client = serializeReportClient(profile, people);
    // Build the timestamp, actor and completion snapshot from server data only.
    const snapshot = {
      ...requestScope, profileId: profile._id,
      authorName: author.fullName?.trim() || author.username?.trim() || "Investment Manager",
      clientName: client.fullName, remarks: value.remarks,
      ...clientReportSnapshot(profile), createdAt: new Date(),
    };
    await ClientReport.init();
    let report;
    let created = true;
    try {
      report = await ClientReport.create(snapshot);
    } catch (error) {
      // Parallel retries share one immutable record through the unique request index.
      if (error?.code !== 11000) throw error;
      report = await ClientReport.findOne(requestScope).select(REPORT_FIELDS).lean();
      if (!report) throw error;
      if (!sameClientReportRequest(report, value)) return json({ error: "This request ID was already used for a different report." }, 409);
      created = false;
    }
    return json({ report: serializeClientReport(report, author.email), serverTime: new Date().toISOString() }, created ? 201 : 200);
  } catch (error) {
    return failure(error);
  }
}

import { NextResponse } from "next/server";
import { verifyToken } from "@/lib/auth";
import { reportHistoryActor, readOnboardingReportTasks, ReportHistoryError } from "@/lib/onboarding/reportHistoryService";
import { notificationClientScope } from "@/lib/notificationReads";
import ClientProfile from "@/models/ClientProfile";
import User from "@/models/User";
import NotificationRead from "@/models/NotificationRead";

export const dynamic = "force-dynamic";
const json = (body, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const id = (value) => String(value?._id || value || "");

// A read-only feed for the shell, bell and inbox. Unlike the client-management
// endpoint, polling this projection does not dispatch scheduled credential mail.
export async function GET(req) {
  try {
    const actor = await reportHistoryActor(await verifyToken(req));
    const [source, profiles, reads] = await Promise.all([
      readOnboardingReportTasks(actor),
      ClientProfile.find(notificationClientScope(actor)).select("_id userId createdAt onboarding.submittedAt onboarding.approvedAt createdByNameSnapshot createdByRoleSnapshot").lean(),
      NotificationRead.find({ companyId: actor.companyId, userId: actor.id }).select("key readAt -_id").lean(),
    ]);
    const people = profiles.length ? await User.find({ _id: { $in: profiles.map((profile) => profile.userId) },
      companyId: actor.companyId, role: "client" }).select("_id fullName username email").lean() : [];
    const names = new Map(people.map((person) => [id(person), person]));
    const clients = profiles.map((profile) => {
      const person = names.get(id(profile.userId));
      return { profileId: id(profile), _id: id(profile), fullName: person?.fullName || person?.username || "Client",
        username: person?.username || "", email: person?.email || "", createdAt: profile.createdAt,
        onboarding: { submittedAt: profile.onboarding?.submittedAt || null, approvedAt: profile.onboarding?.approvedAt || null },
        createdByNameSnapshot: profile.createdByNameSnapshot || "", createdByRoleSnapshot: profile.createdByRoleSnapshot || "" };
    });
    return json({ ...source, clients, reads });
  } catch (error) {
    if (error instanceof ReportHistoryError) return json({ error: error.message, code: error.code }, error.status);
    console.error("Notification feed unavailable.");
    return json({ error: "Unable to load notifications. Please try again." }, 500);
  }
}

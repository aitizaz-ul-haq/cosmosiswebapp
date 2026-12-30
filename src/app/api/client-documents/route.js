import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { verifyToken } from "@/lib/auth";
import { normalizeClientDocuments } from "@/lib/clientDocuments";
import { documentReadScope } from "@/lib/documentAccess";
import ClientProfile from "@/models/ClientProfile";
import User from "@/models/User";

export const dynamic = "force-dynamic";

const validId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);

export async function GET(req) {
  const user = await verifyToken(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // Explicit extra-company grants extend Compliance Officers' document reads.
  // Investment Managers remain limited to their primary company's own/shared clients.
  if (!["supervisor", "rm"].includes(user.role) || !validId(user.companyId) || !validId(user.id)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    await connectToDatabase();
    const scope = await documentReadScope(user);
    if (!scope) return NextResponse.json({ error: "Your account is unavailable." }, { status: 403 });
    const query = { companyId: scope.companyFilter };
    if (user.role === "rm") {
      const id = user.id.toLowerCase();
      query.$or = [{ assignedToUserId: id }, { sharedWithUserIds: id }];
    }
    const profiles = await ClientProfile.find(query)
      .select("_id companyId userId status documents.uploads onboardingForms.revision onboardingForms.completedSnapshot.submittedAt onboardingForms.completedSnapshot.phases.phase onboardingForms.completedSnapshot.phases.completedAt onboardingForms.completedSnapshot.filledFormDocument")
      .sort({ createdAt: -1 })
      .lean();
    const users = profiles.length ? await User.find({
      _id: { $in: profiles.map((profile) => profile.userId) }, companyId: scope.companyFilter, role: "client",
    }).select("_id companyId fullName username").lean() : [];
    const clientsByCompany = new Map(users.map((client) => [`${client.companyId}:${client._id}`, client]));
    const clients = profiles.flatMap((profile) => {
      const client = clientsByCompany.get(`${profile.companyId}:${profile.userId}`);
      return client ? [normalizeClientDocuments({ ...profile, userId: client })] : [];
    });
    return NextResponse.json({ clients }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Client documents request failed.");
    return NextResponse.json({ error: "Unable to load submitted documents. Please try again." }, { status: 500 });
  }
}

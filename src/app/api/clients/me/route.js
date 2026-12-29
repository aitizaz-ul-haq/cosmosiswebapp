import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { verifyToken } from "@/lib/auth";
import ClientProfile from "@/models/ClientProfile";
import User from "@/models/User";
import { deriveOnboardingState } from "@/lib/onboarding/contract";
import { clientOnboardingBlocked, effectiveClientStatus } from "@/lib/clientOnboardingAccess";
import { normalizeClientDocuments } from "@/lib/clientDocuments";

export const dynamic = "force-dynamic";
const validId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
const json = (body, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

// Returns the logged-in client's own onboarding profile (type + progress + data).
export async function GET(req) {
  const tokenUser = await verifyToken(req);
  if (!tokenUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (tokenUser.role !== "client" || !validId(tokenUser.id) || !validId(tokenUser.companyId)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    await connectToDatabase();

    const account = await User.findOne({ _id: tokenUser.id, role: "client", companyId: tokenUser.companyId, isActive: { $ne: false } }).select("_id").lean();
    if (!account) return json({ error: "Your client account is unavailable." }, 403);
    const profile = await ClientProfile.findOne({ userId: tokenUser.id, companyId: tokenUser.companyId }).select("-storagePlacement +onboardingForms").lean();

    if (!profile) {
      return NextResponse.json(
        { error: "No onboarding profile found for this client" },
        { status: 404 }
      );
    }

    let assignedRm = null;
    if (
      profile.assignedToUserId &&
      profile.companyId &&
      String(profile.companyId) === String(tokenUser.companyId)
    ) {
      const rm = await User.findOne({
        _id: profile.assignedToUserId,
        role: "rm",
        companyId: profile.companyId,
        isActive: { $ne: false },
      })
        .select("fullName username email -_id")
        .lean();

      if (rm) {
        assignedRm = {
          name: rm.fullName || rm.username || "",
          email: rm.email || "",
        };
      }
    }

    const onboarding = deriveOnboardingState(profile);
    const status = effectiveClientStatus(profile);
    const statusData = { success: true, status, onboardingType: profile.onboardingType || "individual", onboarding, assignedRm };
    if (new URL(req.url).searchParams.get("view") === "status") return json(statusData);
    const { onboardingForms, storagePlacement, ...safeProfile } = profile;
    const documents = normalizeClientDocuments(profile).documents;
    const visibleProfile = clientOnboardingBlocked(status)
      ? { _id: profile._id, userId: profile.userId, companyId: profile.companyId, companyName: profile.companyName, status: profile.status, updatedAt: profile.updatedAt, onboarding }
      : { ...safeProfile, status, onboarding, documents: { passportUploaded: profile.documents?.passportUploaded === true, utilityBillUploaded: profile.documents?.utilityBillUploaded === true, uploads: documents.map((entry) => ({ ...entry, label: entry.name })) } };
    return json({
      ...statusData,
      success: true,
      onboardingType: profile.onboardingType || "individual",
      onboarding,
      assignedRm,
      profile: visibleProfile,
    });
  } catch (err) {
    console.error("Fetch own client profile error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

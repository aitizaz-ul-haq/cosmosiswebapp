import { NextResponse } from "next/server";
import { synchronizeClientDocumentPlacement } from "@/lib/storage/documentPlacement";
import crypto from "crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { verifyToken } from "@/lib/auth";
import User from "@/models/User";
import Company from "@/models/Company";
import ClientProfile from "@/models/ClientProfile";
import { dispatchScheduledOnboardings } from "@/lib/dispatchScheduledOnboardings";
import { deriveOnboardingState } from "@/lib/onboarding/contract";
import { effectiveClientStatus } from "@/lib/clientOnboardingAccess";

export const dynamic = "force-dynamic";

const ALLOWED_CREATOR_ROLES = new Set(["supervisor", "rm", "superadmin"]);
const LIST_STATUS_FILTERS = new Set([
  "approval_pending",
  "under_review",
  "register",
  "scheduled",
  "ongoing",
  "awaiting_verification",
  "im_verification",
  "compliance_verification",
  "completed",
  "on_hold",
  "cancelled",
]);
const ALLOWED_ONBOARDING_TYPES = new Set(["individual", "joint", "corporate", "trust"]);

const normalizeString = (value) => (typeof value === "string" ? value.trim() : "");

const normalizeEmail = (value) => normalizeString(value).toLowerCase();

const normalizeUsername = (value) => normalizeString(value).toLowerCase();

const buildClientPayload = (profile, user, assignedToUser, createdByUser) => {
  const resolvedUserId = user?._id || profile?.userId || null;
  const assignedToName =
    assignedToUser?.fullName ||
    assignedToUser?.username ||
    profile?.assignedToUserId?.fullName ||
    profile?.assignedToUserId?.username ||
    "";
  let assignedByName = "";

  if (createdByUser?.role === "rm") {
    assignedByName = "Self";
  } else if (createdByUser?.role === "supervisor") {
    assignedByName = createdByUser?.fullName || createdByUser?.username || "";
  } else {
    assignedByName =
      profile?.createdByNameSnapshot ||
      createdByUser?.fullName ||
      createdByUser?.username ||
      "";
  }

  // Shared RMs (populated docs when available, otherwise raw ids)
  const sharedList = Array.isArray(profile?.sharedWithUserIds)
    ? profile.sharedWithUserIds
    : [];
  const sharedWithUserIds = sharedList.map((rm) =>
    rm && typeof rm === "object" && rm._id ? String(rm._id) : String(rm)
  );
  const sharedWithNames = sharedList
    .map((rm) =>
      rm && typeof rm === "object" ? rm.fullName || rm.username || "" : ""
    )
    .filter(Boolean);

  const resolvedOnboardingType = profile?.onboardingType || "individual";
  const onboardingData = deriveOnboardingState(profile || {});

  return {
    _id: resolvedUserId,
    userId: resolvedUserId,
    profileId: profile?._id || null,
    username: user?.username || "",
    fullName: user?.fullName || user?.username || "",
    email: user?.email || "",
    phone: user?.phone || "",
    companyId: profile?.companyId || user?.companyId || null,
    companyName: profile?.companyName || user?.companyName || "",
    assignedToUserId: profile?.assignedToUserId || null,
    assignedToName,
    assignedByName,
    isShared: Boolean(profile?.isShared),
    sharedWithUserIds,
    sharedWithNames,
    status: effectiveClientStatus(profile),
    scheduledRegistrationAt: profile?.scheduledRegistrationAt || null,
    scheduledCountry: profile?.scheduledCountry || "",
    scheduledCity: profile?.scheduledCity || "",
    scheduledTimeZone: profile?.scheduledTimeZone || "",
    rmRemarks: profile?.rmRemarks || "",
    onboardingType: resolvedOnboardingType,
    onboarding: onboardingData,
    createdAt: profile?.createdAt || null,
    updatedAt: profile?.updatedAt || null,
  };
};

export async function GET(req) {
  const tokenUser = verifyToken(req);
  if (!tokenUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!ALLOWED_CREATOR_ROLES.has(tokenUser.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    await connectToDatabase();

    // Backup for the cron job: send any scheduled credentials that are now due
    await dispatchScheduledOnboardings(new URL(req.url).origin).catch((err) =>
      console.error("Dispatch scheduled onboardings error:", err)
    );

    const { searchParams } = new URL(req.url);
    const countOnly = searchParams.get("count");

    const companyId = tokenUser.companyId || null;
    let query = {};

    if (tokenUser.role === "rm") {
      // For RMs, show clients they own (assignedToUserId) OR that are shared with them
      const rmObjectId = new mongoose.Types.ObjectId(tokenUser.id);
      query = {
        $or: [{ assignedToUserId: rmObjectId }, { sharedWithUserIds: rmObjectId }],
      };
      // Add companyId filter only if it exists
      if (companyId) {
        query.companyId = companyId;
      }
    } else if (tokenUser.role === "supervisor") {
      query = { companyId };
    } else if (tokenUser.role === "superadmin" && companyId) {
      query = { companyId };
    }

    const statusFilter = searchParams.get("status");
    if (statusFilter && LIST_STATUS_FILTERS.has(statusFilter)) {
      if (["im_verification", "awaiting_verification"].includes(statusFilter)) {
        query.$and = [{ $or: [{ status: { $in: ["im_verification", "awaiting_verification"] } },
          { status: "ongoing", "onboardingForms.completedSnapshot.submittedAt": { $exists: true } }] }];
      } else query.status = statusFilter;
    }

    // If only count is requested, return the count
    if (countOnly === "true") {
      const count = await ClientProfile.countDocuments(query);
      return NextResponse.json({ success: true, count }, { headers: { "Cache-Control": "private, no-store" } });
    }

    const profiles = await ClientProfile.find(query)
      .select("+onboardingForms")
      .populate("userId", "username fullName email phone companyId companyName")
      .populate("assignedToUserId", "username fullName")
      .populate("createdByUserId", "username fullName role")
      .populate("sharedWithUserIds", "username fullName")
      .lean();

    const clients = profiles.map((profile) =>
      buildClientPayload(
        profile,
        profile.userId,
        profile.assignedToUserId,
        profile.createdByUserId
      )
    );

    return NextResponse.json({ success: true, clients }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("Fetch clients error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

async function createPendingClient(tokenUser, body) {
  const fullName = normalizeString(body.fullName);
  const email = normalizeEmail(body.email);
  const phone = normalizeString(body.phone);
  const rmRemarks = normalizeString(body.rmRemarks);
  const onboardingType = ALLOWED_ONBOARDING_TYPES.has(body.onboardingType)
    ? body.onboardingType
    : "individual";

  const missing = [];
  if (!fullName) missing.push("fullName");
  if (!email) missing.push("email");
  if (!phone) missing.push("phone");
  if (missing.length > 0) {
    return NextResponse.json({ error: "Missing fields", missing }, { status: 400 });
  }

  const companyId = tokenUser.companyId || null;
  if (!companyId) {
    return NextResponse.json({ error: "companyId missing from token" }, { status: 400 });
  }

  try {
    await connectToDatabase();

    const creatorUser = await User.findById(tokenUser.id).select("fullName username role");
    if (!creatorUser) {
      return NextResponse.json({ error: "Creator not found" }, { status: 404 });
    }
    const company = await Company.findById(companyId).select("name");
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    // users.email has a unique index in the database
    if (await User.exists({ email })) {
      return NextResponse.json(
        { error: "A user with this email already exists" },
        { status: 409 }
      );
    }

    // Placeholder credentials; the RM assigns the real ones at registration
    const placeholderPassword = crypto.randomBytes(32).toString("hex");
    const newUser = new User({
      username: `pending-${crypto.randomBytes(8).toString("hex")}`,
      passwordHash: await bcrypt.hash(placeholderPassword, 10),
      role: "client",
      companyId,
      companyName: company.name,
      fullName,
      email,
      phone,
      isActive: false,
      createdBy: tokenUser.id,
    });
    await newUser.save();

    const newProfile = new ClientProfile({
      userId: newUser._id,
      companyId,
      companyName: company.name,
      createdByUserId: tokenUser.id,
      assignedToUserId: tokenUser.id,
      createdByNameSnapshot: creatorUser.fullName || creatorUser.username || "",
      status: "approval_pending",
      rmRemarks,
      onboardingType,
      onboarding: {
        status: "not_started",
        currentStep: 1,
        completedSteps: [],
        progress: 0,
      },
    });
    try {
      await newProfile.save();
    } catch (profileErr) {
      await User.findByIdAndDelete(newUser._id);
      throw profileErr;
    }

    return NextResponse.json({
      success: true,
      client: buildClientPayload(newProfile, newUser, creatorUser, creatorUser),
    });
  } catch (err) {
    console.error("Create pending client error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function POST(req) {
  const tokenUser = verifyToken(req);
  if (!tokenUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!ALLOWED_CREATOR_ROLES.has(tokenUser.role)) {
    return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));

  // RMs only submit basic details; the client awaits supervisor approval
  if (tokenUser.role === "rm") {
    return createPendingClient(tokenUser, body);
  }

  const normalizedUsername = normalizeUsername(body.username);
  const rawPassword = normalizeString(body.password || body.passwordHash);
  const normalizedFullName = normalizeString(body.fullName);
  const normalizedEmail = normalizeEmail(body.email);
  const normalizedPhone = normalizeString(body.phone);

  const missingFields = [];
  if (!normalizedUsername) missingFields.push("username");
  if (!rawPassword) missingFields.push("password");
  if (!normalizedFullName) missingFields.push("fullName");
  if (!normalizedEmail) missingFields.push("email");
  if (!normalizedPhone) missingFields.push("phone");

  if (missingFields.length > 0) {
    return NextResponse.json(
      { error: "Missing fields", missing: missingFields, apiVersion: "clients-post-v1" },
      { status: 400 }
    );
  }

  const companyId = tokenUser.companyId || null;
  if (!companyId) {
    return NextResponse.json({ error: "companyId missing from token" }, { status: 400 });
  }

  const assignedToUserId = body.assignedToUserId || null;

  // New client attributes (with safe defaults / validation)
  const ALLOWED_STATUS = new Set(["ongoing", "on_hold", "cancelled"]);
  const ALLOWED_ONBOARDING_TYPE = new Set(["individual", "joint", "corporate", "trust"]);
  const status = ALLOWED_STATUS.has(body.status) ? body.status : "ongoing";
  const onboardingType = ALLOWED_ONBOARDING_TYPE.has(body.onboardingType)
    ? body.onboardingType
    : "individual";
  const isSharedRequested = Boolean(body.isShared);
  const requestedSharedIds = Array.isArray(body.sharedWithUserIds)
    ? body.sharedWithUserIds.filter((v) => mongoose.isValidObjectId(v)).map(String)
    : [];

  try {
    await connectToDatabase();

    const creatorUser = await User.findById(tokenUser.id).select("fullName username");
    if (!creatorUser) {
      return NextResponse.json({ error: "Creator not found" }, { status: 404 });
    }

    const company = await Company.findById(companyId).select("name");
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    let resolvedAssignedToUserId = null;
    let assignedToUserSnapshot = null;

    if (tokenUser.role === "rm") {
      resolvedAssignedToUserId = tokenUser.id;
    } else {
      if (!assignedToUserId) {
        return NextResponse.json({ error: "assignedToUserId is required" }, { status: 400 });
      }
      if (!mongoose.isValidObjectId(assignedToUserId)) {
        return NextResponse.json({ error: "assignedToUserId is invalid" }, { status: 400 });
      }
      assignedToUserSnapshot = await User.findOne({
        _id: assignedToUserId,
        role: "rm",
        companyId: new mongoose.Types.ObjectId(companyId),
      }).select("_id fullName username");
      if (!assignedToUserSnapshot) {
        return NextResponse.json(
          { error: "Assigned Investment Manager not found for this company" },
          { status: 404 }
        );
      }
      resolvedAssignedToUserId = assignedToUserSnapshot._id;
    }

    // Resolve shared RMs (supervisor/superadmin only). Exclude the primary RM
    // and de-duplicate; every id must be a real RM in this company.
    let resolvedSharedIds = [];
    if (tokenUser.role !== "rm" && isSharedRequested && requestedSharedIds.length > 0) {
      const uniqueRequested = [...new Set(requestedSharedIds)].filter(
        (rmId) => String(rmId) !== String(resolvedAssignedToUserId)
      );
      if (uniqueRequested.length > 0) {
        const validSharedRms = await User.find({
          _id: { $in: uniqueRequested },
          role: "rm",
          companyId: new mongoose.Types.ObjectId(companyId),
        }).select("_id");
        resolvedSharedIds = validSharedRms.map((rm) => rm._id);
      }
    }
    const isShared = resolvedSharedIds.length > 0;

    const hashedPassword = await bcrypt.hash(rawPassword, 10);

    const newUser = new User({
      username: normalizedUsername,
      passwordHash: hashedPassword,
      role: "client",
      companyId,
      companyName: company.name,
      fullName: normalizedFullName,
      email: normalizedEmail,
      phone: normalizedPhone,
      isActive: true,
      createdBy: tokenUser.id,
    });

    await newUser.save();

    const newProfile = new ClientProfile({
      userId: newUser._id,
      companyId,
      companyName: company.name,
      createdByUserId: tokenUser.id,
      assignedToUserId: resolvedAssignedToUserId,
      createdByNameSnapshot: creatorUser.fullName || creatorUser.username || "",
      isShared,
      sharedWithUserIds: resolvedSharedIds,
      status,
      onboardingType,
      onboarding: {
        status: "not_started",
        currentStep: 1,
        completedSteps: [],
        progress: 0,
      },
    });

    await newProfile.save();

    if (!assignedToUserSnapshot) {
      assignedToUserSnapshot = await User.findById(resolvedAssignedToUserId).select(
        "fullName username"
      );
    }

    // Populate shared RM names for the response payload
    if (resolvedSharedIds.length > 0) {
      const sharedDocs = await User.find({ _id: { $in: resolvedSharedIds } }).select(
        "fullName username"
      );
      newProfile.sharedWithUserIds = sharedDocs;
    }

    return NextResponse.json({
      success: true,
      apiVersion: "clients-post-v1",
      client: buildClientPayload(newProfile, newUser, assignedToUserSnapshot),
    });
  } catch (err) {
    console.error("Create client error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function DELETE(req) {
  const tokenUser = verifyToken(req);
  if (!tokenUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!ALLOWED_CREATOR_ROLES.has(tokenUser.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");

  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  if (!mongoose.isValidObjectId(id)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  try {
    await connectToDatabase();

    let profile = await ClientProfile.findById(id).lean();
    if (!profile) {
      profile = await ClientProfile.findOne({ userId: id }).lean();
    }

    if (!profile) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 });
    }

    if (tokenUser.role !== "superadmin") {
      if (String(profile.companyId) !== String(tokenUser.companyId)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (tokenUser.role === "rm") {
        if (String(profile.assignedToUserId) !== String(tokenUser.id)) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      }
    }

    await ClientProfile.findByIdAndDelete(profile._id);
    await User.findByIdAndDelete(profile.userId);

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Delete client error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

async function approveClient(tokenUser, id) {
  try {
    await connectToDatabase();

    let profile = await ClientProfile.findById(id);
    if (!profile) {
      profile = await ClientProfile.findOne({ userId: id });
    }
    if (!profile) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 });
    }
    if (
      tokenUser.role !== "superadmin" &&
      String(profile.companyId) !== String(tokenUser.companyId)
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!["approval_pending", "under_review"].includes(profile.status)) {
      return NextResponse.json(
        { error: "Client is not pending approval" },
        { status: 409 }
      );
    }

    profile.status = "register";
    profile.approvedAt = new Date();
    profile.approvedByUserId = tokenUser.id;
    await profile.save();

    const refreshed = await ClientProfile.findById(profile._id)
      .select("+onboardingForms")
      .populate("userId", "username fullName email phone companyId companyName")
      .populate("assignedToUserId", "username fullName")
      .populate("createdByUserId", "username fullName role")
      .populate("sharedWithUserIds", "username fullName")
      .lean();

    return NextResponse.json({
      success: true,
      client: buildClientPayload(
        refreshed,
        refreshed.userId,
        refreshed.assignedToUserId,
        refreshed.createdByUserId
      ),
    });
  } catch (err) {
    console.error("Approve client error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

async function reviewClient(tokenUser, id) {
  try {
    await connectToDatabase();

    let profile = await ClientProfile.findById(id);
    if (!profile) {
      profile = await ClientProfile.findOne({ userId: id });
    }
    if (!profile) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 });
    }
    if (
      tokenUser.role !== "superadmin" &&
      String(profile.companyId) !== String(tokenUser.companyId)
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (profile.status !== "approval_pending") {
      return NextResponse.json(
        { error: "Client is not pending approval" },
        { status: 409 }
      );
    }

    profile.status = "under_review";
    await profile.save();

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Review client error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function PATCH(req) {
  const tokenUser = verifyToken(req);
  if (!tokenUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!new Set(["supervisor", "superadmin", "rm"]).has(tokenUser.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const isRm = tokenUser.role === "rm";

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");

  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  if (!mongoose.isValidObjectId(id)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  if (body?.action === "approve") {
    if (isRm) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    return approveClient(tokenUser, id);
  }
  if (body?.action === "review") {
    if (isRm) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    return reviewClient(tokenUser, id);
  }
  const assignedToUserId = body?.assignedToUserId || null;

  const ALLOWED_STATUS = new Set(["ongoing", "on_hold", "cancelled"]);
  const ALLOWED_ONBOARDING_TYPE = new Set(["individual", "joint", "corporate", "trust"]);
  const hasStatus = typeof body.status === "string" && ALLOWED_STATUS.has(body.status);
  const hasOnboardingType =
    typeof body.onboardingType === "string" &&
    ALLOWED_ONBOARDING_TYPE.has(body.onboardingType);
  const hasShared = Array.isArray(body.sharedWithUserIds);

  // RMs may only change the status of their own onboarding clients
  if (isRm && (!hasStatus || assignedToUserId || hasOnboardingType || hasShared)) {
    return NextResponse.json({ error: "Investment Managers can only change client status" }, { status: 403 });
  }
  // At least one updatable field must be present
  if (!assignedToUserId && !hasStatus && !hasOnboardingType && !hasShared) {
    return NextResponse.json({ error: "No updatable fields provided" }, { status: 400 });
  }

  if (assignedToUserId && !mongoose.isValidObjectId(assignedToUserId)) {
    return NextResponse.json({ error: "assignedToUserId is invalid" }, { status: 400 });
  }

  try {
    await connectToDatabase();

    let profile = await ClientProfile.findById(id).select("+onboardingForms").lean();
    if (!profile) {
      profile = await ClientProfile.findOne({ userId: id }).select("+onboardingForms").lean();
    }

    if (!profile) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 });
    }

    if (
      tokenUser.role !== "superadmin" &&
      String(profile.companyId) !== String(tokenUser.companyId)
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (isRm) {
      const me = String(tokenUser.id);
      const isOwner =
        String(profile.assignedToUserId) === me ||
        (profile.sharedWithUserIds || []).some((rmId) => String(rmId) === me);
      // approval_pending / under_review / register / scheduled are controlled by their own flows
      if (
        !isOwner ||
        ["approval_pending", "under_review", "register", "scheduled"].includes(profile.status)
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    if ((hasStatus || hasOnboardingType) && ["awaiting_verification", "im_verification", "compliance_verification", "completed"].includes(effectiveClientStatus(profile))) {
      return NextResponse.json({ error: "Submitted onboarding forms can no longer be edited.", code: "ONBOARDING_SUBMITTED" }, { status: 409 });
    }

    const update = {};

    if (assignedToUserId) {
      const assignedUser = await User.findOne({
        _id: assignedToUserId,
        role: "rm",
        companyId: new mongoose.Types.ObjectId(profile.companyId),
      }).select("_id fullName username");

      if (!assignedUser) {
        return NextResponse.json(
          { error: "Assigned Investment Manager not found for this company" },
          { status: 404 }
        );
      }
      update.assignedToUserId = assignedUser._id;
    }

    if (hasStatus) update.status = body.status;
    if (hasOnboardingType) update.onboardingType = body.onboardingType;

    if (hasShared) {
      const primaryRm = String(update.assignedToUserId || profile.assignedToUserId);
      const requested = body.sharedWithUserIds
        .filter((v) => mongoose.isValidObjectId(v))
        .map(String)
        .filter((rmId) => rmId !== primaryRm);
      const uniqueRequested = [...new Set(requested)];
      let resolvedSharedIds = [];
      if (uniqueRequested.length > 0) {
        const validSharedRms = await User.find({
          _id: { $in: uniqueRequested },
          role: "rm",
          companyId: new mongoose.Types.ObjectId(profile.companyId),
        }).select("_id");
        resolvedSharedIds = validSharedRms.map((rm) => rm._id);
      }
      update.sharedWithUserIds = resolvedSharedIds;
      update.isShared = resolvedSharedIds.length > 0;
    }

    const placementChanged = Boolean(assignedToUserId || hasShared);
    if (placementChanged) update["documents.driveLayoutPending"] = true;
    const changed = await ClientProfile.findOneAndUpdate({ _id: profile._id, companyId: profile.companyId, status: profile.status }, { $set: update }, { new: true, runValidators: true }).select("_id").lean();
    if (!changed) return NextResponse.json({ error: "The client status changed. Refresh and try again." }, { status: 409 });

    let storageSyncPending = false;
    if (placementChanged) {
      try {
        const placement = await synchronizeClientDocumentPlacement(String(profile._id));
        storageSyncPending = Boolean(placement?.failed || placement?.deferred);
      } catch {
        // Assignment is saved independently; the durable pending marker lets
        // reconciliation finish Drive copies after temporary storage failures.
        storageSyncPending = true;
      }
    }

    const refreshedProfile = await ClientProfile.findById(profile._id)
      .select("+onboardingForms")
      .populate("userId", "username fullName email phone companyId companyName")
      .populate("assignedToUserId", "username fullName")
      .populate("createdByUserId", "username fullName role")
      .populate("sharedWithUserIds", "username fullName")
      .lean();

    const client = buildClientPayload(
      refreshedProfile,
      refreshedProfile?.userId,
      refreshedProfile?.assignedToUserId,
      refreshedProfile?.createdByUserId
    );

    return NextResponse.json({ success: true, client, storageSyncPending });
  } catch (err) {
    console.error("Update client assignment error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

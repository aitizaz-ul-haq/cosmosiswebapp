import { NextResponse } from "next/server";
import bcrypt from "bcrypt";
import { connectToDatabase } from "@/lib/mongodb";
import { verifyToken } from "@/lib/auth";
import { requireImPermission } from "@/lib/imAccessServer";
import User from "@/models/User";
import Company from "@/models/Company";
import ClientProfile from "@/models/ClientProfile";
import Log from "@/models/Log";
import mongoose from "mongoose";

const userRoles = new Set(["superadmin", "supervisor", "rm", "client"]);
const validId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
const hasDocumentAssignments = (body) => Object.hasOwn(body, "documentCompanyIds");
const badInput = (message, status = 400) => Object.assign(new Error(message), { requestStatus: status });

async function bodyObject(req) {
  let body;
  try { body = await req.json(); } catch { throw badInput("Invalid JSON body"); }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw badInput("An object body is required");
  if (Object.keys(body).some((key) => key.startsWith("$") || key.includes("."))) throw badInput("Unsupported update fields");
  return body;
}

async function activeAdministrator(actor) {
  if (actor?.role !== "superadmin" || !validId(actor.id)) return false;
  return Boolean(await User.findOne({ _id: actor.id, role: "superadmin", isActive: { $ne: false } }).select("_id").lean());
}

// Investment Managers may edit their assigned clients' basic account details,
// never a colleague's credentials or their own permission-bearing account.
async function canManageClientAccount(actor, target) {
  if (actor.role !== "rm") return true;
  if (target.role !== "client") return false;
  return Boolean(await ClientProfile.findOne({ userId: target._id, companyId: actor.companyId,
    assignedToUserId: actor.id }).select("_id").lean());
}

async function documentAssignments(body, role, primaryCompanyId) {
  if (role !== "supervisor") throw badInput("Additional document access is available only for Compliance Officers");
  const values = body.documentCompanyIds;
  if (!Array.isArray(values) || values.length > 20 || values.some((value) => !validId(value))) {
    throw badInput("documentCompanyIds must contain at most 20 company IDs");
  }
  const ids = [...new Set(values.map((value) => value.toLowerCase()))].filter((value) => value !== String(primaryCompanyId).toLowerCase());
  if (ids.length) {
    const companies = await Company.find({ _id: { $in: ids } }).select("_id").lean();
    if (companies.length !== ids.length) throw badInput("An assigned document company was not found", 404);
  }
  return ids;
}

async function auditDocumentAssignments(actor, targetId, companyId, before, after) {
  const previous = (before || []).map(String).sort(), current = (after || []).map(String).sort();
  if (JSON.stringify(previous) === JSON.stringify(current)) return;
  await Log.create({ userId: actor.id, role: "superadmin", companyId: companyId || null,
    action: "officer_document_access_updated", actionTitle: "Update Compliance Officer Document Access",
    metadata: { targetUserId: String(targetId), previousCompanyIds: previous, documentCompanyIds: current } })
    .catch(() => console.error("Document access audit failed"));
}

export async function POST(req) {
  const tokenUser = await verifyToken(req);
  if (!tokenUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let requestBody;
  try { requestBody = await bodyObject(req); }
  catch (error) { return NextResponse.json({ error: error.message }, { status: error.requestStatus || 400 }); }
  if (hasDocumentAssignments(requestBody) && tokenUser.role !== "superadmin") {
    return NextResponse.json({ error: "Only Super Admins can assign document access" }, { status: 403 });
  }
  // console.log("[POST /api/users] body", requestBody);
  const {
    username,
    password,
    passwordHash,
    role,
    companyId,
    fullName,
    email,
    phone,
    assignedToUserId,
  } = requestBody;
  const rawPassword = password ?? passwordHash;
  const normalizedUsername = typeof username === "string" ? username.trim().toLowerCase() : "";
  const normalizedFullName = typeof fullName === "string" ? fullName.trim() : "";
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const normalizedPhone = typeof phone === "string" ? phone.trim() : "";
  if (!userRoles.has(role)) return NextResponse.json({ error: "Invalid role" }, { status: 400 });

  const missingFields = [];
  if (!normalizedUsername) missingFields.push("username");
  if (!rawPassword) missingFields.push("password");
  if (!role) missingFields.push("role");
  if (!normalizedFullName) missingFields.push("fullName");
  if (!normalizedEmail) missingFields.push("email");
  if (!normalizedPhone) missingFields.push("phone");

  if (missingFields.length > 0) {
    return NextResponse.json(
      { error: "Missing fields", missing: missingFields, apiVersion: "users-post-v3" },
      { status: 400 }
    );
  }

  const isClientCreation = role === "client";

  // ✅ Role-based creation rules
  if (isClientCreation) {
    if (!new Set(["supervisor", "rm", "superadmin"]).has(tokenUser.role)) {
      return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    }
  } else if (tokenUser.role === "superadmin") {
    if (role !== "superadmin" && !companyId) {
      return NextResponse.json(
        { error: "Superadmin must assign companyId for non-superadmin users" },
        { status: 403 }
      );
    }
  } else if (tokenUser.role === "supervisor") {
    if (role !== "rm") {
      return NextResponse.json(
        { error: "Compliance Officers can only create Investment Managers" },
        { status: 403 }
      );
    }
  } else if (tokenUser.role === "rm") {
    if (role !== "client") {
      return NextResponse.json(
        { error: "Investment Managers can only create clients" },
        { status: 403 }
      );
    }
  } else {
    return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  }

  try {
    await connectToDatabase();
    if (isClientCreation && !await requireImPermission(tokenUser, "addClients")) {
      return NextResponse.json({ error: "Your Compliance Officer has disabled adding clients.", code: "IM_ADD_CLIENT_ACCESS_DENIED" }, { status: 403 });
    }
    if (tokenUser.role === "superadmin" && !await activeAdministrator(tokenUser)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const resolvedCompanyId = isClientCreation
      ? tokenUser.companyId || null
      : companyId || tokenUser.companyId || null;
    let resolvedCompanyName = null;

    if (resolvedCompanyId) {
      const company = await Company.findById(resolvedCompanyId).select("name");
      if (!company) {
        return NextResponse.json({ error: "Company not found" }, { status: 404 });
      }
      resolvedCompanyName = company.name;
    }

    if (role !== "superadmin" && !resolvedCompanyId) {
      return NextResponse.json({ error: "companyId is required" }, { status: 400 });
    }

    const assignments = hasDocumentAssignments(requestBody)
      ? await documentAssignments(requestBody, role, resolvedCompanyId) : [];
    const hashedPassword = await bcrypt.hash(rawPassword, 10);

    const newUser = new User({
      username: normalizedUsername,
      passwordHash: hashedPassword,
      role,
      companyId: resolvedCompanyId,
      companyName: resolvedCompanyName,
      documentCompanyIds: assignments,
      fullName: normalizedFullName,
      email: normalizedEmail,
      phone: normalizedPhone,
      isActive: true,
      createdBy: tokenUser?.id || null,
    });

    await newUser.save();
    if (tokenUser.role === "superadmin") await auditDocumentAssignments(tokenUser, newUser._id, resolvedCompanyId, [], assignments);

    if (isClientCreation) {
      const creatorUser = await User.findById(tokenUser.id).select("fullName username");
      if (!creatorUser) {
        return NextResponse.json({ error: "Creator not found" }, { status: 404 });
      }

      let resolvedAssignedToUserId = null;

      if (tokenUser.role === "rm") {
        resolvedAssignedToUserId = tokenUser.id;
      } else {
        if (!assignedToUserId) {
          return NextResponse.json({ error: "assignedToUserId is required" }, { status: 400 });
        }
        if (!mongoose.isValidObjectId(assignedToUserId)) {
          return NextResponse.json({ error: "assignedToUserId is invalid" }, { status: 400 });
        }
        const assignedUser = await User.findOne({
          _id: assignedToUserId,
          role: "rm",
          companyId: new mongoose.Types.ObjectId(resolvedCompanyId),
        }).select("_id");
        if (!assignedUser) {
          return NextResponse.json(
            { error: "Assigned Investment Manager not found for this company" },
            { status: 404 }
          );
        }
        resolvedAssignedToUserId = assignedUser._id;
      }

      const newProfile = new ClientProfile({
        userId: newUser._id,
        companyId: resolvedCompanyId,
        companyName: resolvedCompanyName,
        createdByUserId: tokenUser.id,
        assignedToUserId: resolvedAssignedToUserId,
        createdByNameSnapshot: creatorUser.fullName || creatorUser.username || "",
        onboarding: {
          status: "not_started",
          currentStep: 1,
          completedSteps: [],
        },
      });

      await newProfile.save();
    }

    return NextResponse.json({
      success: true,
      apiVersion: "users-post-v3",
      user: {
        _id: newUser._id,
        username: newUser.username,
        role: newUser.role,
        companyId: newUser.companyId,
        companyName: newUser.companyName,
        fullName: newUser.fullName,
        email: newUser.email,
        phone: newUser.phone,
        ...(tokenUser.role === "superadmin" ? { documentCompanyIds: newUser.documentCompanyIds || [] } : {}),
      },
    });
  } catch (err) {
    if (err?.requestStatus) return NextResponse.json({ error: err.message }, { status: err.requestStatus });
    console.error("Create user error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function GET(req) {
  const tokenUser = await verifyToken(req);
  if (!tokenUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await connectToDatabase();
    if (tokenUser.role === "superadmin" && !await activeAdministrator(tokenUser)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const roleFilter = searchParams.get("role");
    const companyIdFilter = searchParams.get("companyId");
    const countOnly = searchParams.get("count");

    let query =
      tokenUser.role === "superadmin"
        ? {}
        : { companyId: new mongoose.Types.ObjectId(tokenUser.companyId) };

    // Apply role filter if provided
    if (roleFilter) {
      query.role = roleFilter;
    }

    // Apply companyId filter if provided (and user is superadmin or owns the company)
    if (companyIdFilter) {
      if (tokenUser.role !== "superadmin" && tokenUser.companyId !== companyIdFilter) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      query.companyId = new mongoose.Types.ObjectId(companyIdFilter);
    }

    // If only count is requested, return the count
    if (countOnly === "true") {
      const count = await User.countDocuments(query);
      return NextResponse.json({ success: true, count });
    }

    const users = await User.find(query)
      .select(`username fullName email phone role companyId companyName isActive${tokenUser.role === "superadmin" ? " +documentCompanyIds" : ""}`)
      .populate("companyId", "name")
      .lean();

    const normalizedUsers = users.map((user) => {
      const { documentCompanyIds, ...safeUser } = user;
      const companyId = user.companyId?._id || user.companyId || null;
      const companyName = user.companyName || user.companyId?.name || "";

      return {
        ...safeUser,
        ...(tokenUser.role === "superadmin" ? { documentCompanyIds: documentCompanyIds || [] } : {}),
        companyId,
        companyName,
        fullName: user.fullName || user.username || "",
        email: user.email || "",
        phone: user.phone || "",
      };
    });

    // Team assignment includes eligible managers even when optional contact
    // details need to be completed; email actions handle those gaps explicitly.
    const filteredUsers = roleFilter === "rm" ? normalizedUsers : normalizedUsers.filter(
      (user) => user.fullName && user.email && user.phone
    );

    return NextResponse.json({ success: true, users: filteredUsers });
  } catch (err) {
    console.error("Fetch users error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function DELETE(req) {
  const tokenUser = await verifyToken(req);
  if (!tokenUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");

  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  try {
    await connectToDatabase();

    const user = await User.findById(id);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (
      tokenUser.role !== "superadmin" &&
      String(user.companyId) !== String(tokenUser.companyId)
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!await canManageClientAccount(tokenUser, user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    await User.findByIdAndDelete(id);

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Delete user error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function PATCH(req) {
  const tokenUser = await verifyToken(req);
  if (!tokenUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");

  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  try {
    const body = await bodyObject(req);
    if (hasDocumentAssignments(body) && tokenUser.role !== "superadmin") {
      return NextResponse.json({ error: "Only Super Admins can assign document access" }, { status: 403 });
    }
    await connectToDatabase();
    if (tokenUser.role === "superadmin" && !await activeAdministrator(tokenUser)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const user = await User.findById(id).select("+documentCompanyIds");
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (
      tokenUser.role !== "superadmin" &&
      String(user.companyId) !== String(tokenUser.companyId)
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!await canManageClientAccount(tokenUser, user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const update = {};

    if (typeof body.username === "string") {
      const normalizedUsername = body.username.trim().toLowerCase();
      if (!normalizedUsername) {
        return NextResponse.json({ error: "username cannot be empty" }, { status: 400 });
      }
      update.username = normalizedUsername;
    }

    if (typeof body.fullName === "string") {
      const normalizedFullName = body.fullName.trim();
      if (!normalizedFullName) {
        return NextResponse.json({ error: "fullName cannot be empty" }, { status: 400 });
      }
      update.fullName = normalizedFullName;
    }

    if (typeof body.email === "string") {
      const normalizedEmail = body.email.trim().toLowerCase();
      if (!normalizedEmail) {
        return NextResponse.json({ error: "email cannot be empty" }, { status: 400 });
      }
      update.email = normalizedEmail;
    }

    if (typeof body.phone === "string") {
      const normalizedPhone = body.phone.trim();
      if (!normalizedPhone) {
        return NextResponse.json({ error: "phone cannot be empty" }, { status: 400 });
      }
      update.phone = normalizedPhone;
    }

    const canEditRoleAndCompany = tokenUser.role === "superadmin";

    if (canEditRoleAndCompany && typeof body.role === "string") {
      update.role = body.role;
    }

    if (canEditRoleAndCompany && typeof body.companyId === "string") {
      update.companyId = body.companyId || null;
    }

    if (typeof body.password === "string" && body.password.trim() !== "") {
      // A client password would let a restricted IM sign in as the client and
      // read submitted material outside the IM permission checks.
      if (tokenUser.role === "rm" && (!await requireImPermission(tokenUser, "submittedInformation")
        || !await requireImPermission(tokenUser, "submittedDocuments"))) {
        return NextResponse.json({ error: "Submitted information and document access are required to reset client credentials.",
          code: "IM_CLIENT_CREDENTIAL_ACCESS_DENIED" }, { status: 403 });
      }
      update.passwordHash = await bcrypt.hash(body.password, 10);
    }

    const nextRole = update.role ?? user.role;
    if (!userRoles.has(nextRole)) return NextResponse.json({ error: "Invalid role" }, { status: 400 });
    let nextCompanyId = update.companyId ?? user.companyId ?? null;
    let nextCompanyName = user.companyName ?? null;

    if (nextRole === "superadmin") {
      nextCompanyId = null;
      nextCompanyName = null;
    } else if (nextCompanyId) {
      const company = await Company.findById(nextCompanyId).select("name");
      if (!company) {
        return NextResponse.json({ error: "Company not found" }, { status: 404 });
      }
      nextCompanyName = company.name;
    } else {
      return NextResponse.json({ error: "companyId is required for non-superadmin users" }, { status: 400 });
    }

    update.role = nextRole;
    update.companyId = nextCompanyId;
    update.companyName = nextCompanyName;
    const previousAssignments = user.documentCompanyIds || [];
    update.documentCompanyIds = hasDocumentAssignments(body)
      ? await documentAssignments(body, nextRole, nextCompanyId)
      : nextRole === "supervisor" ? previousAssignments.filter((value) => String(value) !== String(nextCompanyId)) : [];

    // A concurrent administrator edit may revoke grants or change membership
    // after the read above. Never restore that older access scope with this edit.
    const observedScope = { _id: id, role: user.role, companyId: user.companyId || null,
      ...(previousAssignments.length ? { documentCompanyIds: previousAssignments }
        : { $or: [{ documentCompanyIds: [] }, { documentCompanyIds: { $exists: false } }] }),
    };
    const updatedUser = await User.findOneAndUpdate(observedScope, update, {
      new: true,
      runValidators: true,
    }).select(`username fullName email phone role companyId companyName${tokenUser.role === "superadmin" ? " +documentCompanyIds" : ""}`);
    if (!updatedUser) return NextResponse.json({ error: "User access changed. Reload the user and try again." }, { status: 409 });
    if (tokenUser.role === "superadmin") await auditDocumentAssignments(tokenUser, id, nextCompanyId, previousAssignments, update.documentCompanyIds);

    const { documentCompanyIds: updatedAssignments, ...safeUpdatedUser } = updatedUser?.toObject() || {};
    const normalizedUser = updatedUser
      ? {
          ...safeUpdatedUser,
          companyId: updatedUser.companyId?._id || updatedUser.companyId || null,
          companyName: updatedUser.companyName || "",
          ...(tokenUser.role === "superadmin" ? { documentCompanyIds: updatedAssignments || [] } : {}),
        }
      : null;

    return NextResponse.json({
      success: true,
      user: normalizedUser,
    });
  } catch (err) {
    if (err?.requestStatus) return NextResponse.json({ error: err.message }, { status: err.requestStatus });
    if (err?.code === 11000) {
      return NextResponse.json({ error: "Username already exists" }, { status: 409 });
    }
    console.error("Update user error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

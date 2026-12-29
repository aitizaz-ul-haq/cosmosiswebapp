import { NextResponse } from "next/server";
import bcrypt from "bcrypt";
import { verifyToken } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import User from "@/models/User";
import {
  DEFAULT_PASS_KEY,
  hashPassKey,
  isPassKeyFormat,
  isPassKeySection,
  passKeyStatus,
  sectionsForRole,
} from "@/lib/passKeys";

const NO_STORE = { "Cache-Control": "no-store" };
const HASH_FIELDS = "role +passKeyHashes.information +passKeyHashes.documents";

// Reports, per applicable section, whether the account still uses the default pass key.
export async function GET(req) {
  const decoded = await verifyToken(req);
  if (!decoded?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    await connectToDatabase();
    const user = await User.findById(decoded.id).select(HASH_FIELDS).lean();
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
    return NextResponse.json({ success: true, sections: passKeyStatus(user) }, { headers: NO_STORE });
  } catch (err) {
    console.error("Pass key status error:", err.message);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// Changes one section's pass key after confirming the account password.
export async function PATCH(req) {
  const decoded = await verifyToken(req);
  if (!decoded?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const { section, currentPassword, newPassKey } = body || {};
  if (!isPassKeySection(section)) return NextResponse.json({ error: "Invalid pass key" }, { status: 400 });
  if (typeof currentPassword !== "string" || !currentPassword) {
    return NextResponse.json({ error: "Current password is required", field: "currentPassword" }, { status: 400 });
  }
  if (!isPassKeyFormat(newPassKey)) {
    return NextResponse.json({ error: "The pass key must be exactly 4 digits", field: "newPassKey" }, { status: 400 });
  }
  if (newPassKey === DEFAULT_PASS_KEY) {
    return NextResponse.json({ error: "Choose a pass key other than 0000", field: "newPassKey" }, { status: 400 });
  }

  try {
    await connectToDatabase();
    // passwordHash is not select:false, so it must be listed explicitly in this inclusive projection.
    const user = await User.findById(decoded.id).select(`${HASH_FIELDS} passwordHash`).lean();
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
    if (!sectionsForRole(user.role).includes(section)) {
      return NextResponse.json({ error: "This pass key is not available for your role" }, { status: 403 });
    }
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      return NextResponse.json({ error: "Current password is incorrect", field: "currentPassword" }, { status: 400 });
    }
    const existing = user.passKeyHashes?.[section];
    if (existing && (await bcrypt.compare(newPassKey, existing))) {
      return NextResponse.json({ error: "The new pass key must be different from the current one", field: "newPassKey" }, { status: 400 });
    }

    await User.updateOne({ _id: user._id }, {
      $set: { [`passKeyHashes.${section}`]: await hashPassKey(newPassKey), "passKeyGuard.failures": 0, "passKeyGuard.lockedUntil": null },
    });
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (err) {
    console.error("Change pass key error:", err.message);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

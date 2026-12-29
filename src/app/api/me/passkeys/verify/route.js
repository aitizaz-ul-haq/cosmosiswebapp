import { NextResponse } from "next/server";
import { verifyToken } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import User from "@/models/User";
import {
  PASS_KEY_LOCK_MS,
  PASS_KEY_MAX_FAILURES,
  isDefaultPassKey,
  isPassKeyFormat,
  isPassKeySection,
  matchesPassKey,
  sectionsForRole,
} from "@/lib/passKeys";

const NO_STORE = { "Cache-Control": "no-store" };
const FIELDS = "role +passKeyHashes.information +passKeyHashes.documents +passKeyGuard.failures +passKeyGuard.lockedUntil";

// Verifies a section pass key. Accounts still on the default key must change it first.
export async function POST(req) {
  const decoded = await verifyToken(req);
  if (!decoded?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const { section, passKey } = body || {};
  if (!isPassKeySection(section) || !isPassKeyFormat(passKey)) {
    return NextResponse.json({ error: "Enter your 4-digit pass key" }, { status: 400 });
  }

  try {
    await connectToDatabase();
    const user = await User.findById(decoded.id).select(FIELDS).lean();
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
    if (!sectionsForRole(user.role).includes(section)) {
      return NextResponse.json({ error: "This section is not available for your role" }, { status: 403 });
    }
    if (isDefaultPassKey(user, section)) {
      return NextResponse.json({ error: "Change your default pass key in Settings before opening this section", code: "PASS_KEY_DEFAULT" }, { status: 409, headers: NO_STORE });
    }

    const lockedUntil = user.passKeyGuard?.lockedUntil;
    if (lockedUntil && new Date(lockedUntil) > new Date()) {
      return NextResponse.json({ error: "Too many incorrect attempts. Please try again in a few minutes." }, { status: 429, headers: NO_STORE });
    }

    if (await matchesPassKey(user, section, passKey)) {
      if (user.passKeyGuard?.failures) await User.updateOne({ _id: user._id }, { $set: { "passKeyGuard.failures": 0 } });
      return NextResponse.json({ success: true }, { headers: NO_STORE });
    }

    const updated = await User.findByIdAndUpdate(user._id, { $inc: { "passKeyGuard.failures": 1 } }, { new: true }).select("+passKeyGuard.failures").lean();
    if ((updated?.passKeyGuard?.failures || 0) >= PASS_KEY_MAX_FAILURES) {
      await User.updateOne({ _id: user._id }, { $set: { "passKeyGuard.failures": 0, "passKeyGuard.lockedUntil": new Date(Date.now() + PASS_KEY_LOCK_MS) } });
    }
    return NextResponse.json({ error: "Incorrect pass key" }, { status: 401, headers: NO_STORE });
  } catch (err) {
    console.error("Verify pass key error:", err.message);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

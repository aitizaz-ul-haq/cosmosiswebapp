import { NextResponse } from "next/server";
import bcrypt from "bcrypt";
import { connectToDatabase } from "@/lib/mongodb";
import User from "@/models/User";   // ✅ fixed path
import { verifyToken } from "@/lib/auth";

export async function POST(req) {
  try {
    const actor = await verifyToken(req);
    if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (actor.role !== "superadmin" || !/^[a-f\d]{24}$/i.test(actor.id || "")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    await connectToDatabase();
    const administrator = await User.findOne({ _id: actor.id, role: "superadmin", isActive: { $ne: false } }).select("_id").lean();
    if (!administrator) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const { username, password, role } = await req.json();

    if (!username || !password || !role) {
      return NextResponse.json({ error: "Missing fields" }, { status: 400 });
    }

    const existing = await User.findOne({ username });
    if (existing) {
      return NextResponse.json({ error: "User already exists" }, { status: 400 });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const newUser = new User({ username, passwordHash, role });
    await newUser.save();

    return NextResponse.json({ success: true, user: { username, role } });
  } catch (err) {
    console.error("Account registration failed.");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

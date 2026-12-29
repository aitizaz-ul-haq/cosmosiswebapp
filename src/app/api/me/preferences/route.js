import { NextResponse } from "next/server";
import { verifyToken } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import { normalizePreferences, validatePreferencePatch } from "@/lib/userPreferences";
import User from "@/models/User";

export async function PATCH(req) {
  const decoded = await verifyToken(req);
  if (!decoded?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid preference settings" }, { status: 400 });
  }
  const patch = validatePreferencePatch(body);
  if (!patch) return NextResponse.json({ error: "Invalid preference settings" }, { status: 400 });

  try {
    await connectToDatabase();
    // Dot-path updates preserve other settings, including concurrent updates to a different setting.
    const user = await User.findByIdAndUpdate(decoded.id, {
      $set: Object.fromEntries(Object.entries(patch).map(([key, value]) => [`preferences.${key}`, value])),
    }, { new: true, runValidators: true }).select("preferences").lean();
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
    return NextResponse.json({ success: true, preferences: normalizePreferences(user.preferences) }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Error saving user preferences:", error.message);
    return NextResponse.json({ error: "Unable to save your preferences. Please try again." }, { status: 500 });
  }
}

import jwt from "jsonwebtoken";
import { currentImAccount } from "@/lib/imAccessServer";

export async function verifyToken(req) {
  let token;

  // Case 1: App Router Request cookies
  if (req?.cookies) {
    token = req.cookies.get("token")?.value;
  }

  // Case 2: Direct cookie header (curl or fetch)
  if (!token && req?.headers?.get("cookie")) {
    const cookieHeader = req.headers.get("cookie");
    const match = cookieHeader.match(/token=([^;]+)/);
    if (match) token = match[1];
  }

  // Case 3: Authorization: Bearer
  if (!token && req?.headers?.get("authorization")) {
    const authHeader = req.headers.get("authorization");
    if (authHeader.startsWith("Bearer ")) {
      token = authHeader.substring(7);
    }
  }

  if (!token) return null;

  try {
    const actor = jwt.verify(token, process.env.JWT_SECRET);
    if (actor?.role !== "rm") return actor;
    // Never trust a still-valid JWT after Compliance revokes account access.
    const account = await currentImAccount(actor);
    return account ? { ...actor, isActive: true, imPermissions: account.imPermissions } : null;
  } catch (err) {
    console.error("Session verification failed:", err?.name || "Error");
    return null;
  }
}

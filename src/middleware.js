// src/middleware.js
import { NextResponse } from "next/server";
import { jwtVerify } from "jose";

// ✅ Public routes (no auth required)
const PUBLIC_PATHS = [
  "/login",
  "/api/login",
  "/api/requestdemo",
  "/api/cron",
];

// ✅ Role-based route mapping
const ROLE_RULES = {
  superadmin: [
    "/dashboard",
    "/api/companies",
    "/api/users",
    "/api/clients",
    "/api/log",
    "/api/logs",
    "/api/demo-requests",
    "/api/demo-users",
    "/api/me",
    "/api/logout",
    "/api/verify-password",
    "/api/storage",
    "/api/register",
  ], // full access
  supervisor: [
    "/dashboard",
    "/api/users",
    "/api/companies",
    "/api/clients",
    "/api/teams",
    "/api/team-assessments",
    "/api/client-documents",
    "/api/client-reports",
    "/api/client-onboarding",
    "/api/onboarding-verification",
    "/api/notification-reads",
    "/api/notifications",
    "/api/me",
    "/api/logout",
    "/api/verify-password",
    "/api/log"
  ], // can manage RMs/clients inside own company
  rm: [
    "/dashboard",
    "/api/users",
    "/api/clients",
    "/api/teams",
    "/api/team-assessments",
    "/api/client-documents",
    "/api/client-reports",
    "/api/client-onboarding",
    "/api/onboarding-verification",
    "/api/notification-reads",
    "/api/notifications",
    "/api/me",
    "/api/logout",
    "/api/verify-password",
    "/api/log"
  ], // can manage clients only
  client: [
    "/dashboard",
    "/api/me",
    "/api/clients/me",
    "/api/client-onboarding",
    "/api/client-documents/mine",
    "/api/client-documents/upload",
    "/api/client-documents/file",
    "/api/logout",
    "/api/log"
  ], // only own dashboard
};

async function verifyJWT(token) {
  try {
    return await jwtVerify(
      token,
      new TextEncoder().encode(process.env.JWT_SECRET)
    );
  } catch (err) {
    return null;
  }
}

export async function middleware(req) {
  const { pathname } = req.nextUrl;

  // Session cleanup must also work when the token is missing or expired.
  if (pathname === "/api/logout" || PUBLIC_PATHS.some((path) => pathname.startsWith(path))) {
    return NextResponse.next();
  }

  // get cookie
  const token = req.cookies.get("token")?.value;
  if (!token) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  // verify JWT
  const decoded = await verifyJWT(token);
  if (!decoded) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const user = decoded.payload;

  // ✅ role-based access check
  const allowedPaths = ROLE_RULES[user.role] || [];
  const isAllowed = allowedPaths.some((allowed) => ["/api/client-reports", "/api/client-onboarding", "/api/onboarding-verification", "/api/team-assessments", "/api/storage"].includes(allowed)
    ? pathname === allowed || pathname.startsWith(`${allowed}/`)
    : pathname.startsWith(allowed));

  if (!isAllowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // attach role in headers (optional for server components)
  const res = NextResponse.next();
  res.headers.set("x-user-role", user.role);
  return res;
}

// ✅ Protect dashboard + api routes
export const config = {
  matcher: ["/dashboard/:path*", "/api/:path*"],
};

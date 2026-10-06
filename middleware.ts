import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";

/**
 * Minimal auth middleware.
 * Only job: redirect unauthenticated page visits to /login.
 * Everything is wrapped in try-catch to never cause a redirect loop.
 */

const ROLE_PAGES: Record<string, string[]> = {
  programs:    ["/events"],
  membership:  ["/events"],
  editorial:   ["/analytics", "/email-analytics", "/submissions", "/blogs", "/newsletter"],
  dni:         ["/spotlight"],
  overall:     ["/team"],
  partnership: ["/sponsors"],
  electoral:   ["/elections", "/voters", "/email-analytics"],
  guest:       ["/guest/media", "/guest/email-analytics", "/guest/elections", "/guest/voters", "/guest/profile", "/guest"],
};

export async function middleware(req: NextRequest) {
  try {
    const path = req.nextUrl.pathname;

    // Always skip these
    if (
      path === "/login" ||
      path === "/login/" ||
      path === "/dev" ||
      path === "/dev/" ||
      path.startsWith("/_next") ||
      path.startsWith("/api/auth/") ||
      path.includes(".")
    ) {
      return NextResponse.next();
    }

    // Session check
    let session;
    try {
      session = await getSessionFromRequest(req);
    } catch {
      session = null;
    }

    // API routes: 401, never redirect
    if (path.startsWith("/api/") || path.startsWith("/api")) {
      // Allow cron processor endpoint with valid cron secret (no session cookie needed)
      if (path.startsWith("/api/email-queue/process")) {
        const suppliedSecret =
          req.headers.get("x-cron-secret") ||
          req.headers.get("authorization")?.replace("Bearer ", "") ||
          req.nextUrl.searchParams.get("key");
        const expectedSecret = process.env.CRON_SECRET;
        if (suppliedSecret && expectedSecret && suppliedSecret === expectedSecret) {
          return NextResponse.next();
        }
      }

      if (!session) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      return NextResponse.next();
    }

    // No session -> login
    if (!session) {
      return NextResponse.redirect(new URL("/login", req.url));
    }

    const role = session.role;

    // Guest root redirect to /guest/media
    if (role === "guest" && (path === "/" || path === "/guest")) {
      return NextResponse.redirect(new URL("/guest/media", req.url));
    }

    // Role check (never redirect dev or admin from anything, never redirect other standard roles from /, /media, /leaderboard, /showdown)
    if (
      role !== "admin" &&
      role !== "dev"
    ) {
      if (role === "guest") {
        const allowed = ROLE_PAGES.guest;
        const ok = allowed?.some(
          (p) => path === p || path.startsWith(p + "/")
        );
        if (!ok) {
          return NextResponse.redirect(new URL("/guest/media", req.url));
        }
      } else if (
        path !== "/" &&
        path !== "/media" &&
        path !== "/leaderboard" &&
        path !== "/showdown" &&
        !path.startsWith("/showdown/")
      ) {
        const allowed = ROLE_PAGES[role];
        const ok = allowed?.some(
          (p) => path === p || path.startsWith(p + "/")
        );
        if (!ok) {
          return NextResponse.redirect(new URL("/", req.url));
        }
      }
    }

    return NextResponse.next();
  } catch {
    /* If anything goes wrong, just let the request through rather than loop */
    return NextResponse.next();
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon).*)"],
};

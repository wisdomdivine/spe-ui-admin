import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { processGuestQueue } from "@/lib/mailer";

/**
 * POST /api/guest/email-queue/process
 *
 * Processes pending emails from the guest queue.
 */
export async function POST(req: NextRequest) {
  try {
    const cronSecret =
      req.headers.get("x-cron-secret") ||
      req.headers.get("authorization")?.replace("Bearer ", "") ||
      req.nextUrl.searchParams.get("key");
    const expectedSecret = process.env.CRON_SECRET;

    if (cronSecret && expectedSecret && cronSecret === expectedSecret) {
      // Authorized via cron secret
    } else {
      const session = await getSession();
      if (!session) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    const { searchParams } = new URL(req.url);
    const limit = Math.min(parseInt(searchParams.get("limit") || "50", 10), 200);
    const rounds = Math.min(parseInt(searchParams.get("rounds") || "1", 10), 10);

    let totalSent = 0;
    let totalFailed = 0;
    let remaining = 0;

    for (let i = 0; i < rounds; i++) {
      const result = await processGuestQueue(limit);
      totalSent += result.sent;
      totalFailed += result.failed;
      remaining = result.remaining;

      if (result.sent === 0 && result.failed === 0) break;
      if (remaining <= 0) break;
    }

    return NextResponse.json({
      sent: totalSent,
      failed: totalFailed,
      remaining,
      rounds,
      limit,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to process guest queue";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

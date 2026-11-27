import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { enqueueGuestEmails, processGuestQueue } from "@/lib/mailer";

/**
 * POST /api/guest/email-queue/send
 * Body: { subject, html, recipients: { id, email, label? }[], source }
 *
 * Queues all emails into the guest_email_queue table, then immediately
 * starts processing the queue.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { subject, html, recipients, source } = body;

    if (!subject?.trim()) {
      return NextResponse.json({ error: "Subject is required" }, { status: 400 });
    }
    if (!html?.trim()) {
      return NextResponse.json({ error: "Email body is required" }, { status: 400 });
    }
    if (!Array.isArray(recipients) || recipients.length === 0) {
      return NextResponse.json({ error: "At least one recipient is required" }, { status: 400 });
    }

    const validRecipients = recipients
      .filter((r: { id?: string; email?: string; label?: string; name?: string; accreditation_url?: string }) => r && typeof r.email === "string" && r.email.trim())
      .map((r: { id?: string; email?: string; label?: string; name?: string; accreditation_url?: string }) => ({
        id: r.id || r.email!.trim(),
        email: r.email!.trim(),
        label: r.label || r.name,
        accreditation_url: typeof r.accreditation_url === "string" ? r.accreditation_url : undefined,
      }));

    if (validRecipients.length === 0) {
      return NextResponse.json({ error: "No valid recipients" }, { status: 400 });
    }

    // Step 1: Queue all emails into guest_email_queue
    const { batchId, queued } = await enqueueGuestEmails({
      recipients: validRecipients,
      subject: subject.trim(),
      html,
      source: source || "guest-voters",
    });

    // Step 2: Immediately process a first chunk before returning
    await processGuestQueue(Math.min(queued, 100));

    return NextResponse.json({
      batchId,
      queued,
      total: validRecipients.length,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to queue guest emails";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

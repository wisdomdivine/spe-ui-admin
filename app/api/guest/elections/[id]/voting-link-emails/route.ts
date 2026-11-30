import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { requireSessionAndGuestElectionUnlock } from "@/lib/election-api-guard";
import { fetchAllGuestElectionAssignmentsWithVotersFlat } from "@/lib/postgrest-election-pagination";
import {
  buildCustomVotingLinkEmailHtml,
  buildVotingLinkEmailHtml,
  enqueueGuestEmails,
  processGuestQueue,
} from "@/lib/mailer";
import { formatElectionScheduleLabel, selectVotingLinkRecipients } from "@/lib/voting-link-emails";
import { resolveGuestCommissionName } from "@/lib/guest-commission";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/guest/elections/[id]/voting-link-emails
 * Queues and kicks off pre-formatted or customized voting link emails for assigned guest voters.
 * Body: { mode?: "not_voted" | "all", voter_ids?: string[], subject?: string, message?: string, voting_url?: string }
 */
export async function POST(req: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params;
    const block = await requireSessionAndGuestElectionUnlock(req, id);
    if (block) return block;

    const body = await req.json().catch(() => ({}));
    const mode = body.mode === "all" ? "all" : "not_voted";
    const filterVoterIds: Set<string> | null =
      Array.isArray(body.voter_ids) && body.voter_ids.length > 0
        ? new Set(body.voter_ids.map(String))
        : null;

    const [{ data: election, error: elErr }, votersBundle, { data: profile }] = await Promise.all([
      supabase
        .from("guest_elections")
        .select("id, title, voter_auth_type, election_date, start_time, end_time")
        .eq("id", id)
        .single(),
      fetchAllGuestElectionAssignmentsWithVotersFlat(id),
      supabase
        .from("guest_branding")
        .select("electoral_commission_name, email_sender_name, organization_name, faculty_name, pdf_primary_color")
        .eq("id", "default")
        .maybeSingle(),
    ]);

    if (elErr || !election) {
      return NextResponse.json({ error: "Election not found" }, { status: 404 });
    }
    if (votersBundle.error) {
      return NextResponse.json({ error: votersBundle.error.message }, { status: 500 });
    }

    const recipients = selectVotingLinkRecipients({
      voters: votersBundle.voters,
      mode,
      filterVoterIds,
    });

    if (recipients.length === 0) {
      return NextResponse.json(
        {
          error:
            mode === "not_voted"
              ? "All assigned voters with email addresses have already voted."
              : "No voters with email addresses found.",
        },
        { status: 400 }
      );
    }

    const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://speui.org").replace(/\/+$/, "");
    const defaultVotingUrl = `${baseUrl}/programs/guest-electoral-session/${id}/auth`;
    const customUrl = typeof body.voting_url === "string" ? body.voting_url.trim() : "";
    const votingUrl = /^https?:\/\//i.test(customUrl) ? customUrl : defaultVotingUrl;

    const brandName = resolveGuestCommissionName(profile);
    const customMessage = typeof body.message === "string" ? body.message.trim() : "";
    const customSubject = typeof body.subject === "string" ? body.subject.trim() : "";

    const templateHtml = customMessage
      ? buildCustomVotingLinkEmailHtml({
          electionTitle: election.title,
          messageBody: customMessage,
          votingUrl,
          brandName,
        })
      : buildVotingLinkEmailHtml({
          electionTitle: election.title,
          voterName: "{{VOTER_NAME}}",
          votingUrl,
          authType: election.voter_auth_type === "email" ? "email" : "matric",
          scheduleText: formatElectionScheduleLabel(election),
          brandName,
          accentColor: profile?.pdf_primary_color || "#2563eb",
        });

    const { batchId, queued } = await enqueueGuestEmails({
      recipients,
      subject: customSubject || `Voting Link: ${election.title}`,
      html: templateHtml,
      source: `guest-voting-link:${id}`,
    });

    await processGuestQueue(Math.min(queued, 100));

    return NextResponse.json({
      success: true,
      batchId,
      queued,
      total: recipients.length,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to send voting link emails";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

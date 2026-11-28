import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { requireSessionAndElectionUnlock } from "@/lib/election-api-guard";
import { fetchAllElectionAssignmentsWithVotersFlat } from "@/lib/postgrest-election-pagination";
import { buildAccreditationEmailHtml, enqueueEmails, processQueue } from "@/lib/mailer";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/elections/[id]/accreditation-emails
 * Queues & kicks off personalized one-click accreditation emails for assigned voters.
 * Body: { mode?: "unaccredited" | "all", voter_ids?: string[] }
 */
export async function POST(req: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const block = await requireSessionAndElectionUnlock(req, id);
    if (block) return block;

    const body = await req.json().catch(() => ({}));
    const mode = body.mode === "all" ? "all" : "unaccredited";
    const filterVoterIds: Set<string> | null =
      Array.isArray(body.voter_ids) && body.voter_ids.length > 0
        ? new Set(body.voter_ids.map(String))
        : null;

    const [{ data: election, error: elErr }, votersBundle] = await Promise.all([
      supabase.from("elections").select("id, title").eq("id", id).single(),
      fetchAllElectionAssignmentsWithVotersFlat(id),
    ]);

    if (elErr || !election) {
      return NextResponse.json({ error: "Election not found" }, { status: 404 });
    }
    if (votersBundle.error) {
      return NextResponse.json({ error: votersBundle.error.message }, { status: 500 });
    }

    let targets = votersBundle.voters.filter((v) => v.email && v.email.trim().length > 0);
    if (filterVoterIds) {
      targets = targets.filter((v) => filterVoterIds.has(v.voter_id));
    } else if (mode === "unaccredited") {
      targets = targets.filter((v) => !v.is_accredited);
    }

    if (targets.length === 0) {
      return NextResponse.json(
        { error: mode === "unaccredited" ? "All assigned voters are already accredited." : "No voters with email addresses found." },
        { status: 400 }
      );
    }

    // Ensure every target has an accreditation_token
    const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://speui.org").replace(/\/+$/, "");
    const recipients: { id: string; email: string; label?: string; accreditation_url: string }[] = [];

    for (const v of targets) {
      let token = v.accreditation_token;
      if (!token) {
        token = crypto.randomUUID();
        await supabase
          .from("election_voter_assignments")
          .update({ accreditation_token: token })
          .eq("id", v.assignment_id);
      }
      recipients.push({
        id: v.voter_id,
        email: v.email.trim(),
        label: v.name || "Voter",
        accreditation_url: `${baseUrl}/programs/electoral-session/${id}/accredit?token=${encodeURIComponent(token)}`,
      });
    }

    const templateHtml = buildAccreditationEmailHtml({
      electionTitle: election.title,
      voterName: "{{VOTER_NAME}}",
      accreditationUrl: "{{ACCREDITATION_URL}}",
    });

    const { batchId, queued } = await enqueueEmails({
      recipients,
      subject: `Action Required: Complete Voter Accreditation for ${election.title}`,
      html: templateHtml,
      source: `accreditation:${id}`,
    });

    await processQueue(Math.min(queued, 100));

    return NextResponse.json({
      success: true,
      batchId,
      queued,
      total: recipients.length,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to send accreditation emails";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

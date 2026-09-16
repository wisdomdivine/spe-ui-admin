import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { computeElectionStatus } from "@/lib/election-status";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/guest/elections/[id]/results
 *
 * Returns anonymous guest election results:
 * - Per-position breakdown with candidate vote counts
 * - Overall turnout stats
 * - Timeline of voting activity (hourly buckets)
 *
 * If hide_live_results_from_admin is enabled and election is not Completed,
 * individual scores and winners are masked.
 */
export async function GET(_req: NextRequest, ctx: RouteContext) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await ctx.params;

    const [electionRes, positionsRes, candidatesRes, ballotsRes, votersRes] = await Promise.all([
      supabase
        .from("guest_elections")
        .select("id, title, status, election_date, start_time, end_time, hide_live_results_from_admin")
        .eq("id", id)
        .single(),
      supabase
        .from("guest_election_positions")
        .select("id, title, sort_order")
        .eq("election_id", id)
        .order("sort_order"),
      supabase
        .from("guest_election_candidates")
        .select("id, position_id, name, image_url")
        .eq("election_id", id),
      supabase
        .from("guest_election_ballots")
        .select("id, position_id, candidate_id, created_at")
        .eq("election_id", id),
      supabase
        .from("guest_election_voter_assignments")
        .select("id, has_voted")
        .eq("election_id", id),
    ]);

    if (electionRes.error) return NextResponse.json({ error: electionRes.error.message }, { status: 404 });

    const election = electionRes.data;
    const computedStatus = computeElectionStatus(election);
    const isResultsHidden = Boolean(election.hide_live_results_from_admin) && computedStatus !== "Completed";

    const positions = positionsRes.data || [];
    const candidates = candidatesRes.data || [];
    const ballots = ballotsRes.data || [];
    const assignments = votersRes.data || [];

    const totalVoters = assignments.length;

    // Build per-position results
    const positionResults = positions.map((pos) => {
      const posCandidates = candidates.filter((c) => c.position_id === pos.id);
      const posBallots = ballots.filter((b) => b.position_id === pos.id);
      const totalPosVotes = posBallots.length;
      const noneOfAboveVotes = posBallots.filter((b) => !b.candidate_id || b.candidate_id === "__NONE_OF_ABOVE__").length;

      const candidateResults = posCandidates
        .map((c) => {
          const count = posBallots.filter((b) => b.candidate_id === c.id).length;
          return {
            id: c.id,
            name: c.name,
            image_url: c.image_url,
            votes: count,
            percentage: totalPosVotes > 0 ? Math.round((count / totalPosVotes) * 100) : 0,
          };
        })
        .sort((a, b) => b.votes - a.votes);

      if (noneOfAboveVotes > 0 || totalPosVotes === 0) {
        candidateResults.push({
          id: "none_of_above",
          name: "None of the Above",
          image_url: null,
          votes: noneOfAboveVotes,
          percentage: totalPosVotes > 0 ? Math.round((noneOfAboveVotes / totalPosVotes) * 100) : 0,
        });
      }

      candidateResults.sort((a, b) => b.votes - a.votes);

      const leader = candidateResults.length > 0 && candidateResults[0].votes > 0 ? candidateResults[0] : null;
      const isTied = leader && candidateResults.filter((c) => c.votes === leader.votes).length > 1;

      return {
        id: pos.id,
        title: pos.title,
        sort_order: pos.sort_order,
        total_votes: totalPosVotes,
        candidates: candidateResults,
        leader: isTied ? null : leader,
        is_tied: !!isTied,
      };
    });

    const positionTotals = positionResults.map((p) => p.total_votes);
    const voteTallyMin = positionTotals.length === 0 ? 0 : Math.min(...positionTotals);
    const voteTallyMax = positionTotals.length === 0 ? 0 : Math.max(...positionTotals);

    const votedCount = assignments.filter((a) => a.has_voted).length || voteTallyMin;
    const notVotedCount = Math.max(0, totalVoters - votedCount);
    const turnoutPercent = totalVoters > 0 ? Math.round((votedCount / totalVoters) * 100) : 0;

    if (isResultsHidden) {
      const maskedPositions = positions.map((pos) => ({
        id: pos.id,
        title: pos.title,
        sort_order: pos.sort_order,
        total_votes: null,
        candidates: candidates
          .filter((c) => c.position_id === pos.id)
          .map((c) => ({
            id: c.id,
            name: c.name,
            image_url: c.image_url,
            votes: null,
            percentage: null,
          })),
        leader: null,
        is_tied: false,
      }));

      const maskedPayload = {
        election: {
          ...election,
          status: computedStatus,
        },
        is_results_hidden: true,
        turnout: {
          total_voters: totalVoters,
          voted: votedCount,
          not_voted: notVotedCount,
          percentage: turnoutPercent,
          vote_tally_min: null,
          vote_tally_max: null,
        },
        positions: maskedPositions,
        timeline: [],
        total_votes: null,
      };

      return NextResponse.json(maskedPayload, {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
          Pragma: "no-cache",
        },
      });
    }

    const timeline: Record<string, number> = {};
    for (const b of ballots) {
      if (b.created_at) {
        const hour = new Date(b.created_at).toISOString().slice(0, 13) + ":00";
        timeline[hour] = (timeline[hour] || 0) + 1;
      }
    }
    const timelineArray = Object.entries(timeline)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([time, count]) => ({ time, count }));

    const payload = {
      election: {
        ...election,
        status: computedStatus,
      },
      is_results_hidden: false,
      turnout: {
        total_voters: totalVoters,
        voted: votedCount,
        not_voted: notVotedCount,
        percentage: turnoutPercent,
        vote_tally_min: voteTallyMin,
        vote_tally_max: voteTallyMax,
      },
      positions: positionResults,
      timeline: timelineArray,
      total_votes: ballots.length,
    };

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
        Pragma: "no-cache",
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

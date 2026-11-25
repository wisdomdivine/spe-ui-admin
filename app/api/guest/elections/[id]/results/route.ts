import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { computeElectionStatus } from "@/lib/election-status";
import { requireSessionAndGuestElectionUnlock } from "@/lib/election-api-guard";
import {
  fetchAllGuestElectionAssignmentsTurnout,
  fetchAllGuestElectionBallots,
} from "@/lib/postgrest-election-pagination";

export const dynamic = "force-dynamic";
export const revalidate = 0;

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
export async function GET(req: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const block = await requireSessionAndGuestElectionUnlock(req, id);
    if (block) return block;

    const [electionRes, positionsRes, candidatesRes, ballotsBundle, assignmentsBundle] = await Promise.all([
      supabase
        .from("guest_elections")
        .select("id, title, status, election_date, start_time, end_time, hide_live_results_from_admin, is_open")
        .eq("id", id)
        .single(),
      supabase
        .from("guest_election_positions")
        .select("id, title, sort_order, position_type, allow_multiple, min_selections, max_selections, eligible_levels, eligible_departments, eligible_constituencies")
        .eq("election_id", id)
        .order("sort_order"),
      supabase
        .from("guest_election_candidates")
        .select("id, position_id, name, image_url")
        .eq("election_id", id),
      fetchAllGuestElectionBallots(id),
      fetchAllGuestElectionAssignmentsTurnout(id),
    ]);

    if (electionRes.error) return NextResponse.json({ error: electionRes.error.message }, { status: 404 });
    if (ballotsBundle.error) {
      return NextResponse.json({ error: ballotsBundle.error.message }, { status: 500 });
    }
    if (assignmentsBundle.error) {
      return NextResponse.json({ error: assignmentsBundle.error.message }, { status: 500 });
    }

    const election = electionRes.data;
    const computedStatus = computeElectionStatus(election);
    const isClosed = !election.is_open || election.status === "Completed" || computedStatus === "Completed";
    const isResultsHidden = Boolean(election.hide_live_results_from_admin) && !isClosed;

    const positions = positionsRes.data || [];
    const candidates = candidatesRes.data || [];
    const ballots = ballotsBundle.rows;
    const assignments = assignmentsBundle.rows;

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
          name: "Void",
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
        position_type: pos.position_type || "executive",
        allow_multiple: Boolean(pos.allow_multiple),
        min_selections: pos.min_selections ?? 1,
        max_selections: pos.max_selections ?? 1,
        eligible_levels: pos.eligible_levels || [],
        eligible_departments: pos.eligible_departments || [],
        eligible_constituencies: pos.eligible_constituencies || [],
        total_votes: totalPosVotes,
        candidates: candidateResults,
        leader: isTied ? null : leader,
        is_tied: !!isTied,
      };
    });

    const unrestrictedSingleTotals = positionResults
      .filter(
        (p) =>
          !p.allow_multiple &&
          p.eligible_levels.length === 0 &&
          p.eligible_departments.length === 0 &&
          p.eligible_constituencies.length === 0
      )
      .map((p) => p.total_votes);
    const positionTotals = positionResults.map((p) => p.total_votes);
    const voteTallyMin = positionTotals.length === 0 ? 0 : Math.min(...positionTotals);
    const voteTallyMax = positionTotals.length === 0 ? 0 : Math.max(...positionTotals);

    const assignmentsVoted = assignments.filter((a) => a.has_voted).length;
    const ledgerSingleMin = unrestrictedSingleTotals.length > 0 ? Math.min(...unrestrictedSingleTotals) : 0;
    const votedCount = unrestrictedSingleTotals.length > 0 && ledgerSingleMin > 0 ? ledgerSingleMin : assignmentsVoted;
    const notVotedCount = Math.max(0, totalVoters - votedCount);
    const turnoutPercent = totalVoters > 0 ? Math.round((votedCount / totalVoters) * 100) : 0;

    if (isResultsHidden) {
      const maskedPositions = positions.map((pos) => ({
        id: pos.id,
        title: pos.title,
        sort_order: pos.sort_order,
        allow_multiple: Boolean(pos.allow_multiple),
        min_selections: pos.min_selections ?? 1,
        max_selections: pos.max_selections ?? 1,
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
        try {
          const dt = new Date(b.created_at);
          if (!isNaN(dt.getTime())) {
            const hour = dt.toISOString().slice(0, 13) + ":00:00Z";
            timeline[hour] = (timeline[hour] || 0) + 1;
          }
        } catch {}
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

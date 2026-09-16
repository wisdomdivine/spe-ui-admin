import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { computeElectionStatus } from "@/lib/election-status";

/**
 * GET /api/guest/elections/[id]/results - returns breakdown of votes for each position and candidate
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;

    const [electionRes, positionsRes, candidatesRes, ballotsRes, votersCountRes] = await Promise.all([
      supabase.from("guest_elections").select("id, title, status, election_date, start_time, end_time, hide_live_results_from_admin").eq("id", id).single(),
      supabase.from("guest_election_positions").select("id, title, sort_order").eq("election_id", id).order("sort_order"),
      supabase.from("guest_election_candidates").select("id, position_id, name, image_url").eq("election_id", id),
      supabase.from("guest_election_ballots").select("position_id, candidate_id").eq("election_id", id),
      supabase.from("guest_election_voter_assignments").select("id, has_voted").eq("election_id", id),
    ]);

    if (electionRes.error) return NextResponse.json({ error: electionRes.error.message }, { status: 404 });

    const election = electionRes.data;
    const computedStatus = computeElectionStatus(election);
    const isResultsHidden = Boolean(election.hide_live_results_from_admin) && computedStatus !== "Completed";

    const totalAssigned = votersCountRes.data?.length || 0;
    const totalVoted = (votersCountRes.data || []).filter((v) => v.has_voted).length;

    if (isResultsHidden) {
      const maskedPositions = (positionsRes.data || []).map((pos) => {
        const posCandidates = (candidatesRes.data || [])
          .filter((c) => c.position_id === pos.id)
          .map((cand) => ({
            id: cand.id,
            name: cand.name,
            image_url: cand.image_url,
            votes: null,
            percentage: null,
          }));

        return {
          id: pos.id,
          title: pos.title,
          total_votes: null,
          candidates: posCandidates,
          leader: null,
          is_tied: false,
        };
      });

      return NextResponse.json({
        election: {
          ...election,
          status: computedStatus,
        },
        is_results_hidden: true,
        total_assigned: totalAssigned,
        total_voted: totalVoted,
        turnout_percentage: totalAssigned > 0 ? Math.round((totalVoted / totalAssigned) * 100) : 0,
        positions: maskedPositions,
      });
    }

    // Count ballots per candidate
    const voteCounts = new Map<string, number>();
    for (const b of ballotsRes.data || []) {
      if (b.candidate_id) {
        voteCounts.set(b.candidate_id, (voteCounts.get(b.candidate_id) || 0) + 1);
      }
    }

    const positions = (positionsRes.data || []).map((pos) => {
      const posCandidates = (candidatesRes.data || [])
        .filter((c) => c.position_id === pos.id)
        .map((cand) => {
          const votes = voteCounts.get(cand.id) || 0;
          return {
            id: cand.id,
            name: cand.name,
            image_url: cand.image_url,
            votes,
          };
        })
        .sort((a, b) => b.votes - a.votes);

      const totalPositionVotes = posCandidates.reduce((sum, c) => sum + c.votes, 0);

      return {
        id: pos.id,
        title: pos.title,
        total_votes: totalPositionVotes,
        candidates: posCandidates.map((c) => ({
          ...c,
          percentage: totalPositionVotes > 0 ? Math.round((c.votes / totalPositionVotes) * 100) : 0,
        })),
      };
    });

    return NextResponse.json({
      election: {
        ...election,
        status: computedStatus,
      },
      is_results_hidden: false,
      total_assigned: totalAssigned,
      total_voted: totalVoted,
      turnout_percentage: totalAssigned > 0 ? Math.round((totalVoted / totalAssigned) * 100) : 0,
      positions,
    });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

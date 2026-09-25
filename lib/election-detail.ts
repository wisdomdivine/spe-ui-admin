import { ledgerBallotCountForElection } from "@/lib/election-ledger-ballots";
import {
  fetchAllElectionAssignmentsWithVotersFlat,
  fetchAllGuestElectionAssignmentsWithVotersFlat,
} from "@/lib/postgrest-election-pagination";
import { supabase } from "@/lib/supabase";
import { electionRowWithoutSecret } from "@/lib/election-access";

export async function fetchElectionDetailForAdmin(id: string): Promise<
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; status: number; error: string }
> {
  const [electionRes, positionsRes, candidatesRes, votersBundle, ballotsCounted] = await Promise.all([
    supabase.from("elections").select("*").eq("id", id).single(),
    supabase.from("election_positions").select("*").eq("election_id", id).order("sort_order"),
    supabase.from("election_candidates").select("*").eq("election_id", id).order("created_at"),
    fetchAllElectionAssignmentsWithVotersFlat(id),
    ledgerBallotCountForElection(id).catch(() => undefined as number | undefined),
  ]);

  if (electionRes.error) {
    return { ok: false, status: 404, error: electionRes.error.message };
  }

  if (votersBundle.error) {
    return { ok: false, status: 500, error: votersBundle.error.message };
  }

  const safeElection = electionRowWithoutSecret(electionRes.data as Record<string, unknown>);

  const candidates = (candidatesRes.data || []).map((c: any) => ({
    ...c,
    bio: c.manifesto || c.bio || null,
    manifesto: c.manifesto || c.bio || null,
  }));

  return {
    ok: true,
    data: {
      ...safeElection,
      positions: positionsRes.data || [],
      candidates,
      voters: votersBundle.voters,
      ...(typeof ballotsCounted === "number" ? { ballots_counted: ballotsCounted } : {}),
    },
  };
}

export async function fetchGuestElectionDetailForAdmin(id: string): Promise<
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; status: number; error: string }
> {
  const [electionRes, positionsRes, candidatesRes, votersBundle] = await Promise.all([
    supabase.from("guest_elections").select("*").eq("id", id).single(),
    supabase.from("guest_election_positions").select("*").eq("election_id", id).order("sort_order"),
    supabase.from("guest_election_candidates").select("*").eq("election_id", id).order("created_at"),
    fetchAllGuestElectionAssignmentsWithVotersFlat(id),
  ]);

  if (electionRes.error) {
    return { ok: false, status: 404, error: electionRes.error.message };
  }

  const voters = votersBundle.voters;

  const { access_password, ...safeElection } = electionRes.data;

  const candidates = (candidatesRes.data || []).map((c: any) => ({
    ...c,
    bio: c.manifesto || c.bio || null,
    manifesto: c.manifesto || c.bio || null,
  }));

  return {
    ok: true,
    data: {
      ...safeElection,
      has_access_password: typeof access_password === "string" && access_password.length > 0,
      positions: positionsRes.data || [],
      candidates,
      voters,
      positions_count: positionsRes.data?.length || 0,
      candidates_count: candidates.length,
      voters_count: voters.length,
    },
  };
}

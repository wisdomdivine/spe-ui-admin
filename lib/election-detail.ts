import { ledgerBallotCountForElection } from "@/lib/election-ledger-ballots";
import { fetchAllElectionAssignmentsWithVotersFlat } from "@/lib/postgrest-election-pagination";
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
  const [electionRes, positionsRes, candidatesRes, votersRes] = await Promise.all([
    supabase.from("guest_elections").select("*").eq("id", id).single(),
    supabase.from("guest_election_positions").select("*").eq("election_id", id).order("sort_order"),
    supabase.from("guest_election_candidates").select("*").eq("election_id", id).order("created_at"),
    supabase.from("guest_election_voter_assignments").select("id, election_id, voter_id, has_voted, voted_at, created_at, guest_voters(*)").eq("election_id", id),
  ]);

  if (electionRes.error) {
    return { ok: false, status: 404, error: electionRes.error.message };
  }

  const voters = (votersRes.data || []).map((row: any) => {
    const v = row.guest_voters;
    return {
      assignment_id: String(row.id || `${id}_${row.voter_id}`),
      election_id: String(row.election_id || id),
      voter_id: String(row.voter_id),
      has_voted: Boolean(row.has_voted),
      voted_at: row.voted_at,
      assigned_at: String(row.created_at || ""),
      name: v?.name != null ? String(v.name) : "",
      matric_number: v?.matric_number != null ? String(v.matric_number) : "",
      email: v?.email != null ? String(v.email) : "",
      level: v?.level != null ? String(v.level) : null,
      department: v?.department != null ? String(v.department) : null,
    };
  });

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

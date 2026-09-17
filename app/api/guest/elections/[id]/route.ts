import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

/**
 * GET /api/guest/elections/[id] - fetch a single guest election with details
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;

    const [electionRes, positionsRes, candidatesRes, votersRes] = await Promise.all([
      supabase.from("guest_elections").select("*").eq("id", id).single(),
      supabase.from("guest_election_positions").select("*").eq("election_id", id).order("sort_order"),
      supabase.from("guest_election_candidates").select("*").eq("election_id", id),
      supabase.from("guest_election_voter_assignments").select("id, election_id, voter_id, has_voted, voted_at, created_at, guest_voters(*)").eq("election_id", id),
    ]);

    if (electionRes.error) return NextResponse.json({ error: electionRes.error.message }, { status: 404 });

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

    const election = {
      ...electionRes.data,
      has_access_password: Boolean(electionRes.data.access_password),
      positions: positionsRes.data || [],
      candidates: candidatesRes.data || [],
      voters,
      positions_count: positionsRes.data?.length || 0,
      candidates_count: candidatesRes.data?.length || 0,
      voters_count: voters.length,
    };

    return NextResponse.json(election);
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * PATCH /api/guest/elections/[id] - update guest election fields
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const body = await req.json();

    const { data: current, error: currentErr } = await supabase
      .from("guest_elections")
      .select("*")
      .eq("id", id)
      .single();

    if (currentErr || !current) return NextResponse.json({ error: "Election not found" }, { status: 404 });

    const updates: Record<string, unknown> = {};
    if (body.title !== undefined) updates.title = body.title;
    if (body.description !== undefined) updates.description = body.description;
    if (body.status !== undefined) updates.status = body.status;
    if (body.is_open !== undefined) updates.is_open = body.is_open;
    if (body.show_live_voter_names !== undefined) updates.show_live_voter_names = body.show_live_voter_names;
    if (body.election_date !== undefined) updates.election_date = body.election_date;
    if (body.start_time !== undefined) updates.start_time = body.start_time;
    if (body.end_time !== undefined) updates.end_time = body.end_time;
    if (body.access_password !== undefined) updates.access_password = body.access_password;
    if (body.hide_live_results_from_admin !== undefined && !current.hide_live_results_from_admin) {
      updates.hide_live_results_from_admin = Boolean(body.hide_live_results_from_admin);
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({
        ...current,
        has_access_password: Boolean(current.access_password),
      });
    }

    const { data, error } = await supabase
      .from("guest_elections")
      .update(updates)
      .eq("id", id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({
      ...data,
      has_access_password: Boolean(data.access_password),
    });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * DELETE /api/guest/elections/[id] - delete a guest election
 */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;

    // Delete dependent tables first to avoid any foreign key constraints
    await supabase.from("guest_election_ballots").delete().eq("election_id", id);
    await supabase.from("guest_election_voter_assignments").delete().eq("election_id", id);
    await supabase.from("guest_election_candidates").delete().eq("election_id", id);
    await supabase.from("guest_election_positions").delete().eq("election_id", id);

    const { error } = await supabase
      .from("guest_elections")
      .delete()
      .eq("id", id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

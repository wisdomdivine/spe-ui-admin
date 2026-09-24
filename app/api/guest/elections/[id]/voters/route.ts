import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { requireSessionAndGuestElectionUnlock } from "@/lib/election-api-guard";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/guest/elections/[id]/voters - list voters assigned to this guest election
 */
export async function GET(
  req: NextRequest,
  { params }: RouteContext
) {
  try {
    const { id } = await params;
    const block = await requireSessionAndGuestElectionUnlock(req, id);
    if (block) return block;

    const { data: assignments, error } = await supabase
      .from("guest_election_voter_assignments")
      .select("voter_id, has_voted, voted_at, guest_voters(*)")
      .eq("election_id", id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const voters = (assignments || []).map((row: any) => {
      const v = row.guest_voters;
      return {
        id: v?.id || row.voter_id,
        assignment_id: `${id}_${row.voter_id}`,
        name: v?.name || "Unknown",
        matric_number: v?.matric_number || "",
        email: v?.email || "",
        level: v?.level || "",
        department: v?.department || "",
        has_voted: Boolean(row.has_voted),
        voted_at: row.voted_at,
      };
    });

    return NextResponse.json(voters);
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * POST /api/guest/elections/[id]/voters - assign voter(s) to this guest election
 */
export async function POST(
  req: NextRequest,
  { params }: RouteContext
) {
  try {
    const { id } = await params;
    const block = await requireSessionAndGuestElectionUnlock(req, id);
    if (block) return block;

    const body = await req.json();

    const voterIds: string[] = body.voter_ids || [];
    const uniqueVoterIds = Array.from(new Set(voterIds));
    if (uniqueVoterIds.length === 0) {
      return NextResponse.json({ error: "No voter IDs provided" }, { status: 400 });
    }

    const assignments = uniqueVoterIds.map((voterId) => ({
      election_id: id,
      voter_id: voterId,
    }));

    // Chunk assignments into batches of 200
    const BATCH_SIZE = 200;
    let assignedTotal = 0;

    for (let i = 0; i < assignments.length; i += BATCH_SIZE) {
      const chunk = assignments.slice(i, i + BATCH_SIZE);
      const { data, error } = await supabase
        .from("guest_election_voter_assignments")
        .upsert(chunk, { onConflict: "election_id,voter_id" })
        .select("id");

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      assignedTotal += data?.length || chunk.length;
    }

    return NextResponse.json({ assigned: assignedTotal }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * DELETE /api/guest/elections/[id]/voters - unassign voter(s)
 */
export async function DELETE(
  req: NextRequest,
  { params }: RouteContext
) {
  try {
    const { id } = await params;
    const block = await requireSessionAndGuestElectionUnlock(req, id);
    if (block) return block;

    const { searchParams } = new URL(req.url);
    const voterId = searchParams.get("voter_id");
    const clearAll = searchParams.get("clear") === "true";

    if (clearAll) {
      const { error } = await supabase
        .from("guest_election_voter_assignments")
        .delete()
        .eq("election_id", id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ success: true });
    }

    if (!voterId) {
      return NextResponse.json({ error: "voter_id or clear=true required" }, { status: 400 });
    }

    const { error } = await supabase
      .from("guest_election_voter_assignments")
      .delete()
      .eq("election_id", id)
      .eq("voter_id", voterId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

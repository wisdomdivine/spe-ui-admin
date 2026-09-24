import { NextRequest, NextResponse } from "next/server";
import { fetchAllElectionAssignmentsWithVotersFlat } from "@/lib/postgrest-election-pagination";
import { supabase } from "@/lib/supabase";
import { requireSessionAndElectionUnlock } from "@/lib/election-api-guard";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/elections/[id]/voters - list voters assigned to this election
 * Returns voter data joined from the global voters table + has_voted status
 */
export async function GET(req: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const block = await requireSessionAndElectionUnlock(req, id);
    if (block) return block;

    const { voters, error } = await fetchAllElectionAssignmentsWithVotersFlat(id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json(voters);
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * POST /api/elections/[id]/voters - assign voter(s) to this election
 *
 * Body: { voter_ids: string[] }
 */
export async function POST(req: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const block = await requireSessionAndElectionUnlock(req, id);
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
        .from("election_voter_assignments")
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
 * DELETE /api/elections/[id]/voters - unassign voter(s) from this election
 *
 * Query params:
 *   voter_id  – single voter to unassign
 *   clear     – "true" to unassign all voters
 */
export async function DELETE(req: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const block = await requireSessionAndElectionUnlock(req, id);
    if (block) return block;
    const { searchParams } = new URL(req.url);
    const voterId = searchParams.get("voter_id");
    const clearAll = searchParams.get("clear") === "true";

    if (clearAll) {
      const { error } = await supabase.from("election_voter_assignments").delete().eq("election_id", id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ success: true, message: "All voters unassigned" });
    }

    if (!voterId) return NextResponse.json({ error: "voter_id or clear=true required" }, { status: 400 });

    const { error } = await supabase
      .from("election_voter_assignments")
      .delete()
      .eq("election_id", id)
      .eq("voter_id", voterId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

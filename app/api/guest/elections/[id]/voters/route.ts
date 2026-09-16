import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

/**
 * GET /api/guest/elections/[id]/voters - list voters assigned to this guest election
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;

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
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const body = await req.json();

    const voterIds: string[] = body.voter_ids || [];
    if (voterIds.length === 0) {
      return NextResponse.json({ error: "No voter IDs provided" }, { status: 400 });
    }

    const assignments = voterIds.map((voterId) => ({
      election_id: id,
      voter_id: voterId,
    }));

    const { data, error } = await supabase
      .from("guest_election_voter_assignments")
      .upsert(assignments, { onConflict: "election_id,voter_id" })
      .select();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ assigned: data?.length || 0 }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * DELETE /api/guest/elections/[id]/voters - unassign voter(s)
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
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

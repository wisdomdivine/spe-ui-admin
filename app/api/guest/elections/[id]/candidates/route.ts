import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

/**
 * GET /api/guest/elections/[id]/candidates
 * POST /api/guest/elections/[id]/candidates
 * DELETE /api/guest/elections/[id]/candidates
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const { data, error } = await supabase
      .from("guest_election_candidates")
      .select("*")
      .eq("election_id", id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(data || []);
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const body = await req.json();

    if (!body.name?.trim() || !body.position_id) {
      return NextResponse.json({ error: "Candidate name and position are required" }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("guest_election_candidates")
      .insert({
        election_id: id,
        position_id: body.position_id,
        name: body.name.trim(),
        matric_number: body.matric_number || null,
        image_url: body.image_url || null,
        manifesto: body.manifesto || "",
      })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(data, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const candidateId = searchParams.get("candidate_id");

    if (!candidateId) {
      return NextResponse.json({ error: "candidate_id query param is required" }, { status: 400 });
    }

    const { error } = await supabase
      .from("guest_election_candidates")
      .delete()
      .eq("id", candidateId)
      .eq("election_id", id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { requireSessionAndGuestElectionUnlock } from "@/lib/election-api-guard";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/guest/elections/[id]/candidates
 * POST /api/guest/elections/[id]/candidates
 * PATCH /api/guest/elections/[id]/candidates
 * DELETE /api/guest/elections/[id]/candidates
 */
export async function GET(
  req: NextRequest,
  { params }: RouteContext
) {
  try {
    const { id } = await params;
    const block = await requireSessionAndGuestElectionUnlock(req, id);
    if (block) return block;

    const { data, error } = await supabase
      .from("guest_election_candidates")
      .select("*")
      .eq("election_id", id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const mapped = (data || []).map((c: any) => ({
      ...c,
      bio: c.manifesto || c.bio || null,
      manifesto: c.manifesto || c.bio || null,
    }));
    return NextResponse.json(mapped);
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: RouteContext
) {
  try {
    const { id } = await params;
    const block = await requireSessionAndGuestElectionUnlock(req, id);
    if (block) return block;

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
        manifesto: body.manifesto || body.bio || "",
      })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const mapped = {
      ...data,
      bio: data.manifesto || data.bio || null,
      manifesto: data.manifesto || data.bio || null,
    };
    return NextResponse.json(mapped, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: RouteContext
) {
  try {
    const { id } = await params;
    const block = await requireSessionAndGuestElectionUnlock(req, id);
    if (block) return block;

    const body = await req.json();
    const candidateId = body.candidate_id;
    if (!candidateId) return NextResponse.json({ error: "candidate_id required" }, { status: 400 });

    const updates: Record<string, unknown> = {};
    if (body.position_id !== undefined) updates.position_id = body.position_id;
    if (body.name !== undefined) updates.name = body.name.trim();
    if (body.matric_number !== undefined) updates.matric_number = body.matric_number || null;
    if (body.image_url !== undefined) updates.image_url = body.image_url || null;
    if (body.manifesto !== undefined) {
      updates.manifesto = body.manifesto || null;
    } else if (body.bio !== undefined) {
      updates.manifesto = body.bio || null;
    }

    const { data, error } = await supabase
      .from("guest_election_candidates")
      .update(updates)
      .eq("id", candidateId)
      .eq("election_id", id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const mapped = {
      ...data,
      bio: data.manifesto || data.bio || null,
      manifesto: data.manifesto || data.bio || null,
    };
    return NextResponse.json(mapped);
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: RouteContext
) {
  try {
    const { id } = await params;
    const block = await requireSessionAndGuestElectionUnlock(req, id);
    if (block) return block;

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

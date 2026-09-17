import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { requireSessionAndGuestElectionUnlock } from "@/lib/election-api-guard";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/guest/elections/[id]/positions
 * POST /api/guest/elections/[id]/positions
 * PATCH /api/guest/elections/[id]/positions
 * DELETE /api/guest/elections/[id]/positions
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
      .from("guest_election_positions")
      .select("*")
      .eq("election_id", id)
      .order("sort_order");

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(data || []);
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

    if (!body.title?.trim()) {
      return NextResponse.json({ error: "Position title is required" }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("guest_election_positions")
      .insert({
        election_id: id,
        title: body.title.trim(),
        description: body.description || "",
        sort_order: body.sort_order || 0,
      })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(data, { status: 201 });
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
    const positionId = body.position_id;
    if (!positionId) return NextResponse.json({ error: "position_id is required" }, { status: 400 });

    const updates: Record<string, unknown> = {};
    if (body.title !== undefined) updates.title = body.title.trim();
    if (body.description !== undefined) updates.description = body.description || null;
    if (body.sort_order !== undefined) updates.sort_order = body.sort_order;

    const { data, error } = await supabase
      .from("guest_election_positions")
      .update(updates)
      .eq("id", positionId)
      .eq("election_id", id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(data);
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
    const positionId = searchParams.get("position_id");

    if (!positionId) {
      return NextResponse.json({ error: "position_id query param is required" }, { status: 400 });
    }

    const { error } = await supabase
      .from("guest_election_positions")
      .delete()
      .eq("id", positionId)
      .eq("election_id", id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

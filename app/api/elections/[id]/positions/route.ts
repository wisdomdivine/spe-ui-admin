import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { requireSessionAndElectionUnlock } from "@/lib/election-api-guard";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function sanitizeStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of val) {
    const cleaned = String(item ?? "").trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out;
}

function parseSelectionSettings(body: Record<string, unknown>):
  | { ok: true; allow_multiple: boolean; min_selections: number; max_selections: number }
  | { ok: false; error: string } {
  const allowMultiple = Boolean(body.allow_multiple);
  if (!allowMultiple) {
    return { ok: true, allow_multiple: false, min_selections: 1, max_selections: 1 };
  }
  const minSel = Number(body.min_selections ?? 1);
  const maxSel = Number(body.max_selections ?? 2);
  if (!Number.isInteger(minSel) || !Number.isInteger(maxSel)) {
    return { ok: false, error: "Min and max selections must be whole numbers." };
  }
  if (minSel < 0) {
    return { ok: false, error: "Minimum selections cannot be negative." };
  }
  if (maxSel < 2) {
    return { ok: false, error: "Maximum selections must be at least 2 when multi-select is enabled." };
  }
  if (minSel > maxSel) {
    return { ok: false, error: "Minimum selections cannot exceed maximum selections." };
  }
  return { ok: true, allow_multiple: true, min_selections: minSel, max_selections: maxSel };
}

/**
 * POST /api/elections/[id]/positions - add a position
 */
export async function POST(req: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const block = await requireSessionAndElectionUnlock(req, id);
    if (block) return block;
    const body = await req.json();

    const sel = parseSelectionSettings(body);
    if (!sel.ok) return NextResponse.json({ error: sel.error }, { status: 400 });

    const positionType = body.position_type === "legislative" ? "legislative" : "executive";
    const eligibleLevels = sanitizeStringArray(body.eligible_levels);
    const eligibleDepartments = sanitizeStringArray(body.eligible_departments);
    const eligibleConstituencies = sanitizeStringArray(body.eligible_constituencies ?? body.eligible_floors);

    const { data, error } = await supabase
      .from("election_positions")
      .insert({
        election_id: id,
        title: body.title,
        description: body.description || null,
        sort_order: body.sort_order ?? 0,
        position_type: positionType,
        allow_multiple: sel.allow_multiple,
        min_selections: sel.min_selections,
        max_selections: sel.max_selections,
        eligible_levels: eligibleLevels,
        eligible_departments: eligibleDepartments,
        eligible_constituencies: eligibleConstituencies,
      })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(data, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * DELETE /api/elections/[id]/positions - delete a position (body: { position_id })
 */
export async function DELETE(req: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const block = await requireSessionAndElectionUnlock(req, id);
    if (block) return block;

    const { searchParams } = new URL(req.url);
    const positionId = searchParams.get("position_id");
    if (!positionId) return NextResponse.json({ error: "position_id required" }, { status: 400 });

    const { error } = await supabase.from("election_positions").delete().eq("id", positionId).eq("election_id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * PATCH /api/elections/[id]/positions - update a position
 */
export async function PATCH(req: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const block = await requireSessionAndElectionUnlock(req, id);
    if (block) return block;

    const body = await req.json();
    const positionId = body.position_id;
    if (!positionId) return NextResponse.json({ error: "position_id required" }, { status: 400 });

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (body.title !== undefined) updates.title = body.title;
    if (body.description !== undefined) updates.description = body.description || null;
    if (body.sort_order !== undefined) updates.sort_order = body.sort_order;
    if (body.position_type !== undefined) {
      updates.position_type = body.position_type === "legislative" ? "legislative" : "executive";
    }
    if (body.eligible_levels !== undefined) updates.eligible_levels = sanitizeStringArray(body.eligible_levels);
    if (body.eligible_departments !== undefined) updates.eligible_departments = sanitizeStringArray(body.eligible_departments);
    if (body.eligible_constituencies !== undefined || body.eligible_floors !== undefined) {
      updates.eligible_constituencies = sanitizeStringArray(body.eligible_constituencies ?? body.eligible_floors);
    }

    if (
      body.allow_multiple !== undefined ||
      body.min_selections !== undefined ||
      body.max_selections !== undefined
    ) {
      const sel = parseSelectionSettings(body);
      if (!sel.ok) return NextResponse.json({ error: sel.error }, { status: 400 });
      updates.allow_multiple = sel.allow_multiple;
      updates.min_selections = sel.min_selections;
      updates.max_selections = sel.max_selections;
    }

    const { data, error } = await supabase
      .from("election_positions")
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

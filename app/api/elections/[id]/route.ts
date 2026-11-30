import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import {
  assertElectionUnlockedOrNoPassword,
  electionRowWithoutSecret,
  hashElectionAccessPassword,
  verifyElectionAccessPassword,
} from "@/lib/election-access";
import { fetchElectionDetailForAdmin } from "@/lib/election-detail";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/elections/[id] - get a single election with all related data
 * When an access password is set, send `Authorization: Bearer <token>` from POST .../unlock.
 */
export async function GET(req: NextRequest, ctx: RouteContext) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await ctx.params;

    const blocked = await assertElectionUnlockedOrNoPassword(req, id);
    if (blocked) return blocked;

    const detail = await fetchElectionDetailForAdmin(id);
    if (!detail.ok) return NextResponse.json({ error: detail.error }, { status: detail.status });

    return NextResponse.json(detail.data);
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * PATCH /api/elections/[id] - update election details
 */
export async function PATCH(req: NextRequest, ctx: RouteContext) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await ctx.params;

    const blocked = await assertElectionUnlockedOrNoPassword(req, id);
    if (blocked) return blocked;

    const body = await req.json();

    // Fetch current election to validate against
    const { data: current, error: fetchErr } = await supabase
      .from("elections")
      .select("*")
      .eq("id", id)
      .single();
    if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 404 });

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.title !== undefined) updates.title = body.title;
    if (body.description !== undefined) updates.description = body.description;
    if (body.status !== undefined) updates.status = body.status;
    if (body.is_open !== undefined) updates.is_open = body.is_open;
    if (body.show_live_voter_names !== undefined) updates.show_live_voter_names = body.show_live_voter_names;
    if (body.voter_auth_type !== undefined) {
      updates.voter_auth_type = body.voter_auth_type === "email" ? "email" : "matric";
    }
    if (body.election_type !== undefined) {
      updates.election_type =
        body.election_type === "legislative" || body.election_type === "both"
          ? body.election_type
          : "executive";
    }
    if (body.require_accreditation !== undefined) {
      updates.require_accreditation = Boolean(body.require_accreditation);
    }
    if (body.send_vote_receipt !== undefined) {
      updates.send_vote_receipt = Boolean(body.send_vote_receipt);
    }
    // Once hide_live_results_from_admin is set to true, it is permanently locked and cannot be disabled
    if (body.hide_live_results_from_admin !== undefined && !current.hide_live_results_from_admin) {
      updates.hide_live_results_from_admin = Boolean(body.hide_live_results_from_admin);
    }

    // Handle date/time updates
    const newDate = body.election_date !== undefined ? body.election_date : current.election_date;
    const newStart = body.start_time !== undefined ? body.start_time : current.start_time;
    const newEnd = body.end_time !== undefined ? body.end_time : current.end_time;

    if (body.election_date !== undefined) updates.election_date = body.election_date;
    if (body.start_time !== undefined) updates.start_time = body.start_time;
    if (body.end_time !== undefined) updates.end_time = body.end_time;

    // Only validate date/time if a scheduling field is actually being changed
    const isScheduleChange = body.election_date !== undefined || body.start_time !== undefined || body.end_time !== undefined;
    if (isScheduleChange && (newDate || newStart || newEnd)) {
      const v = validateElectionTimes(newDate, newStart, newEnd, true);
      if (v) return NextResponse.json({ error: v }, { status: 400 });
    }

    if (body.access_password_clear === true) {
      updates.access_password_hash = null;
    } else if (typeof body.access_password === "string") {
      const p = body.access_password.trim();
      if (p.length > 0) {
        if (p.length < 6) {
          return NextResponse.json({ error: "Access password must be at least 6 characters" }, { status: 400 });
        }
        updates.access_password_hash = await hashElectionAccessPassword(p);
      }
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(electionRowWithoutSecret(current as Record<string, unknown>));
    }

    const { data, error } = await supabase.from("elections").update(updates).eq("id", id).select().single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(electionRowWithoutSecret(data as Record<string, unknown>));
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/* ── Helper: validate election date/time fields ── */
function validateElectionTimes(
  date?: string | null,
  startTime?: string | null,
  endTime?: string | null,
  isEditingExisting = false,
): string | null {
  if (!date || !startTime || !endTime) {
    return "Election date, start time, and end time must all be provided together.";
  }

  const today = new Date().toISOString().slice(0, 10);
  if (!isEditingExisting && date < today) {
    return "Election date cannot be in the past.";
  }

  if (startTime === endTime) {
    return "Start time and end time cannot be the same.";
  }

  if (endTime <= startTime) {
    return "End time must be after start time.";
  }

  if (!isEditingExisting && date === today) {
    const now = new Date();
    const nowTime = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
    if (startTime < nowTime) {
      return "Start time has already passed for today. Choose a future time or later date.";
    }
  }

  return null;
}

/**
 * DELETE /api/elections/[id] - delete an election (cascades to positions, candidates, voters)
 * Accepts Authorization Bearer token, x-election-password header, or body.password
 */
export async function DELETE(req: NextRequest, ctx: RouteContext) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await ctx.params;

    const { data: current, error: currentErr } = await supabase
      .from("elections")
      .select("id, access_password_hash")
      .eq("id", id)
      .single();

    if (currentErr || !current) return NextResponse.json({ error: "Election not found" }, { status: 404 });

    if (current.access_password_hash) {
      let authorized = false;

      // 1. Check body password if sent
      try {
        const body = await req.json();
        if (typeof body?.password === "string" && body.password.length > 0) {
          authorized = await verifyElectionAccessPassword(body.password, current.access_password_hash);
          if (!authorized) {
            return NextResponse.json(
              { error: "Incorrect access password", code: "INVALID_PASSWORD" },
              { status: 401 }
            );
          }
        }
      } catch {}

      // 2. Check x-election-password header
      if (!authorized) {
        const headerPass = req.headers.get("x-election-password");
        if (headerPass) {
          authorized = await verifyElectionAccessPassword(headerPass, current.access_password_hash);
          if (!authorized) {
            return NextResponse.json(
              { error: "Incorrect access password", code: "INVALID_PASSWORD" },
              { status: 401 }
            );
          }
        }
      }

      // 3. Check unlock token
      if (!authorized) {
        const blocked = await assertElectionUnlockedOrNoPassword(req, id);
        if (blocked) return blocked;
      }
    }

    await supabase.from("election_ballots").delete().eq("election_id", id);
    await supabase.from("election_voter_assignments").delete().eq("election_id", id);
    await supabase.from("election_candidates").delete().eq("election_id", id);
    await supabase.from("election_positions").delete().eq("election_id", id);

    const { error } = await supabase.from("elections").delete().eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

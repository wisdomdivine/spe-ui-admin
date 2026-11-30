import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import {
  assertGuestElectionUnlockedOrNoPassword,
  guestElectionRowWithoutSecret,
  hashElectionAccessPassword,
  verifyGuestElectionAccessPassword,
} from "@/lib/election-access";
import { fetchGuestElectionDetailForAdmin } from "@/lib/election-detail";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/guest/elections/[id] - fetch a single guest election with details
 */
export async function GET(req: NextRequest, { params }: RouteContext) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;

    const blocked = await assertGuestElectionUnlockedOrNoPassword(req, id);
    if (blocked) return blocked;

    const detail = await fetchGuestElectionDetailForAdmin(id);
    if (!detail.ok) return NextResponse.json({ error: detail.error }, { status: detail.status });

    return NextResponse.json(detail.data);
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * PATCH /api/guest/elections/[id] - update guest election fields
 */
export async function PATCH(req: NextRequest, { params }: RouteContext) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;

    const blocked = await assertGuestElectionUnlockedOrNoPassword(req, id);
    if (blocked) return blocked;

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
    if (body.election_date !== undefined) updates.election_date = body.election_date;
    if (body.start_time !== undefined) updates.start_time = body.start_time;
    if (body.end_time !== undefined) updates.end_time = body.end_time;
    if (body.is_hidden !== undefined) updates.is_hidden = Boolean(body.is_hidden);
    if (body.hide_live_results_from_admin !== undefined && !current.hide_live_results_from_admin) {
      updates.hide_live_results_from_admin = Boolean(body.hide_live_results_from_admin);
    }

    if (body.access_password_clear === true) {
      updates.access_password = null;
    } else if (typeof body.access_password === "string") {
      const p = body.access_password.trim();
      if (p.length > 0) {
        if (p.length < 6) {
          return NextResponse.json({ error: "Access password must be at least 6 characters" }, { status: 400 });
        }
        updates.access_password = await hashElectionAccessPassword(p);
      }
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(guestElectionRowWithoutSecret(current as Record<string, unknown>));
    }

    const { data, error } = await supabase
      .from("guest_elections")
      .update(updates)
      .eq("id", id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(guestElectionRowWithoutSecret(data as Record<string, unknown>));
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * DELETE /api/guest/elections/[id] - delete a guest election
 * Accepts Authorization Bearer token, x-election-password header, or body.password
 */
export async function DELETE(req: NextRequest, { params }: RouteContext) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;

    // Check if election exists
    const { data: current, error: currentErr } = await supabase
      .from("guest_elections")
      .select("id, access_password")
      .eq("id", id)
      .single();

    if (currentErr || !current) return NextResponse.json({ error: "Election not found" }, { status: 404 });

    if (current.access_password) {
      let authorized = false;

      // 1. Check body password if sent
      try {
        const body = await req.json();
        if (typeof body?.password === "string" && body.password.length > 0) {
          authorized = await verifyGuestElectionAccessPassword(body.password, current.access_password);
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
          authorized = await verifyGuestElectionAccessPassword(headerPass, current.access_password);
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
        const blocked = await assertGuestElectionUnlockedOrNoPassword(req, id);
        if (blocked) return blocked;
      }
    }

    // Delete dependent tables first to avoid any foreign key constraints
    await supabase.from("guest_voter_otps").delete().eq("election_id", id);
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

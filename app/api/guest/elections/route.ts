import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import {
  guestElectionRowWithoutSecret,
  hashElectionAccessPassword,
} from "@/lib/election-access";

/**
 * GET /api/guest/elections - list all guest elections with summary counts
 */
export async function GET() {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { data, error } = await supabase
      .from("guest_elections")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const enriched = await Promise.all(
      (data || []).map(async (election) => {
        const [positions, candidates, voters] = await Promise.all([
          supabase.from("guest_election_positions").select("id", { count: "exact", head: true }).eq("election_id", election.id),
          supabase.from("guest_election_candidates").select("id", { count: "exact", head: true }).eq("election_id", election.id),
          supabase.from("guest_election_voter_assignments").select("id", { count: "exact", head: true }).eq("election_id", election.id),
        ]);
        const safe = guestElectionRowWithoutSecret(election as Record<string, unknown>);
        return {
          ...safe,
          positions_count: positions.count || 0,
          candidates_count: candidates.count || 0,
          voters_count: voters.count || 0,
        };
      })
    );

    return NextResponse.json(enriched);
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * POST /api/guest/elections - create a new guest election
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json();

    if (!body.title?.trim()) {
      return NextResponse.json({ error: "Title is required" }, { status: 400 });
    }

    const rawAccess =
      typeof body.access_password === "string" && body.access_password.trim().length > 0
        ? body.access_password.trim()
        : null;

    if (rawAccess && rawAccess.length < 6) {
      return NextResponse.json({ error: "Access password must be at least 6 characters" }, { status: 400 });
    }

    const access_password = rawAccess ? await hashElectionAccessPassword(rawAccess) : null;

    const electionType =
      body.election_type === "legislative" || body.election_type === "both"
        ? body.election_type
        : "executive";

    const { data, error } = await supabase
      .from("guest_elections")
      .insert({
        title: body.title.trim(),
        description: body.description || "",
        status: body.status || "Draft",
        is_open: body.is_open || false,
        show_live_voter_names: body.show_live_voter_names !== false,
        election_date: body.election_date || null,
        start_time: body.start_time || null,
        end_time: body.end_time || null,
        access_password,
        hide_live_results_from_admin: Boolean(body.hide_live_results_from_admin),
        voter_auth_type: body.voter_auth_type === "email" ? "email" : "matric",
        election_type: electionType,
        require_accreditation: Boolean(body.require_accreditation),
        send_vote_receipt: Boolean(body.send_vote_receipt),
      })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({
      ...guestElectionRowWithoutSecret(data as Record<string, unknown>),
      positions_count: 0,
      candidates_count: 0,
      voters_count: 0,
    }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

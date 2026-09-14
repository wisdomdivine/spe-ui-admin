import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

/**
 * GET /api/events/registrations - list all event registrations for admin
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const eventName = searchParams.get("event");

    let query = supabase
      .from("event_registrations")
      .select("*")
      .order("created_at", { ascending: false });

    if (eventName) {
      query = query.eq("event_name", eventName);
    }

    const { data, error } = await query;

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(data || []);
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * Handle updating attendance / day claiming checkboxes.
 * Enforces one-way transition: once checked (true), a day can never be unchecked.
 */
async function handleUpdate(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json();
    const { id, day1_claimed, day2_claimed, day3_claimed, day4_claimed, day5_claimed } = body;

    if (!id) {
      return NextResponse.json({ error: "Missing registration ID" }, { status: 400 });
    }

    // Fetch existing record to guarantee checked states are strictly permanent
    const { data: existing, error: fetchErr } = await supabase
      .from("event_registrations")
      .select("day1_claimed, day2_claimed, day3_claimed, day4_claimed, day5_claimed")
      .eq("id", id)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: "Registration not found" }, { status: 404 });
    }

    // Enforce strictly one-way check: existing true remains true forever
    const updatePayload = {
      day1_claimed: Boolean(existing.day1_claimed || day1_claimed === true),
      day2_claimed: Boolean(existing.day2_claimed || day2_claimed === true),
      day3_claimed: Boolean(existing.day3_claimed || day3_claimed === true),
      day4_claimed: Boolean(existing.day4_claimed || day4_claimed === true),
      day5_claimed: Boolean(existing.day5_claimed || day5_claimed === true),
    };

    const { data, error } = await supabase
      .from("event_registrations")
      .update(updatePayload)
      .eq("id", id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  return handleUpdate(req);
}

export async function PUT(req: NextRequest) {
  return handleUpdate(req);
}

import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

/**
 * POST /api/guest/elections/[id]/unlock - verify election access password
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
    const password = body.password || "";

    const { data: election, error } = await supabase
      .from("guest_elections")
      .select("access_password")
      .eq("id", id)
      .single();

    if (error || !election) {
      return NextResponse.json({ error: "Election not found" }, { status: 404 });
    }

    if (!election.access_password || election.access_password === password) {
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Incorrect access password" }, { status: 401 });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

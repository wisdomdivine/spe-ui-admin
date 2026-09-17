import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { verifyGuestElectionAccessPassword, signElectionUnlockToken } from "@/lib/election-access";
import { fetchGuestElectionDetailForAdmin } from "@/lib/election-detail";

/**
 * POST /api/guest/elections/[id]/unlock - verify election access password
 * Returns short-lived JWT token + complete election detail for the admin view.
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
    const password = typeof body?.password === "string" ? body.password : "";

    const { data: election, error } = await supabase
      .from("guest_elections")
      .select("access_password")
      .eq("id", id)
      .single();

    if (error || !election) {
      return NextResponse.json({ error: "Election not found" }, { status: 404 });
    }

    if (!election.access_password) {
      return NextResponse.json({ error: "This election does not require an access password" }, { status: 400 });
    }

    const ok = await verifyGuestElectionAccessPassword(password, election.access_password);
    if (!ok) {
      return NextResponse.json({ error: "Incorrect access password" }, { status: 401 });
    }

    const detail = await fetchGuestElectionDetailForAdmin(id);
    if (!detail.ok) {
      return NextResponse.json({ error: detail.error }, { status: detail.status });
    }

    const token = await signElectionUnlockToken(id);
    return NextResponse.json({ token, election: detail.data });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}


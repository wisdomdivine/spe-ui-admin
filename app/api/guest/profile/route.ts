import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

export const DEFAULT_BRANDING = {
  id: "default",
  organization_name: "Association of Faculty of Arts Students",
  organization_acronym: "AFAS",
  organization_full_name: "Association of Faculty of Arts Students · University of Ibadan",
  logo_url: "/afas-logo.png",
  cobranding_title: "SPE UI x AFAS",
  hero_title: "Guest Voting,\nSecure & Direct.",
  hero_description: "Electoral portal provided in collaboration with the Association of Faculty of Arts Students (AFAS), University of Ibadan.",
  portal_badge: "Official AFAS Electoral Portal",
  auth_badge: "AFAS Voter Verification",
  faculty_name: "Faculty of Arts",
};

/**
 * GET /api/guest/profile - fetch guest branding profile
 */
export async function GET() {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { data, error } = await supabase
      .from("guest_branding")
      .select("*")
      .eq("id", "default")
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(data || DEFAULT_BRANDING);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Internal server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

/**
 * PUT /api/guest/profile - update guest branding profile
 */
export async function PUT(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json();

    const payload = {
      id: "default",
      organization_name: (body.organization_name ?? DEFAULT_BRANDING.organization_name).trim(),
      organization_acronym: (body.organization_acronym ?? DEFAULT_BRANDING.organization_acronym).trim(),
      organization_full_name: (body.organization_full_name ?? DEFAULT_BRANDING.organization_full_name).trim(),
      logo_url: (body.logo_url ?? DEFAULT_BRANDING.logo_url).trim(),
      cobranding_title: (body.cobranding_title ?? DEFAULT_BRANDING.cobranding_title).trim(),
      hero_title: (body.hero_title ?? DEFAULT_BRANDING.hero_title).trim(),
      hero_description: (body.hero_description ?? DEFAULT_BRANDING.hero_description).trim(),
      portal_badge: (body.portal_badge ?? DEFAULT_BRANDING.portal_badge).trim(),
      auth_badge: (body.auth_badge ?? DEFAULT_BRANDING.auth_badge).trim(),
      faculty_name: (body.faculty_name ?? DEFAULT_BRANDING.faculty_name).trim(),
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from("guest_branding")
      .upsert(payload, { onConflict: "id" })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Internal server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

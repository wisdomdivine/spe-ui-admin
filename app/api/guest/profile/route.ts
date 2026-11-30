import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

export const DEFAULT_BRANDING = {
  id: "default",
  organization_name: "Guest Electoral Session",
  organization_acronym: "Guest",
  organization_full_name: "Guest Electoral Session, University of Ibadan",
  logo_url: "/guest-logo.svg",
  cobranding_title: "SPE UI x Guest",
  hero_title: "Guest Voting,\nSecure & Direct.",
  hero_description: "Official guest electoral portal provided in collaboration with partner organizations and student associations, University of Ibadan.",
  portal_badge: "Official Guest Electoral Portal",
  auth_badge: "Guest Voter Verification",
  faculty_name: "Guest Session",
  electoral_commission_name: "",
  email_sender_name: "SEMS",
  hide_completed_elections: false,
  pdf_header_title: "",
  pdf_commission_title: "INDEPENDENT ELECTORAL COMMISSION",
  pdf_institution_title: "UNIVERSITY OF IBADAN",
  pdf_primary_color: "#B40F69",
  pdf_watermark_url: "",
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
      electoral_commission_name: (body.electoral_commission_name ?? DEFAULT_BRANDING.electoral_commission_name).trim(),
      email_sender_name: (body.email_sender_name ?? DEFAULT_BRANDING.email_sender_name).trim() || DEFAULT_BRANDING.email_sender_name,
      hide_completed_elections: body.hide_completed_elections !== undefined ? Boolean(body.hide_completed_elections) : DEFAULT_BRANDING.hide_completed_elections,
      pdf_header_title: (body.pdf_header_title ?? DEFAULT_BRANDING.pdf_header_title).trim(),
      pdf_commission_title: (body.pdf_commission_title ?? DEFAULT_BRANDING.pdf_commission_title).trim(),
      pdf_institution_title: (body.pdf_institution_title ?? DEFAULT_BRANDING.pdf_institution_title).trim(),
      pdf_primary_color: (body.pdf_primary_color ?? DEFAULT_BRANDING.pdf_primary_color).trim(),
      pdf_watermark_url: (body.pdf_watermark_url ?? DEFAULT_BRANDING.pdf_watermark_url).trim(),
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

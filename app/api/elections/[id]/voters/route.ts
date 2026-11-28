import { NextRequest, NextResponse } from "next/server";
import { fetchAllElectionAssignmentsWithVotersFlat } from "@/lib/postgrest-election-pagination";
import { supabase } from "@/lib/supabase";
import { requireSessionAndElectionUnlock } from "@/lib/election-api-guard";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/elections/[id]/voters - list voters assigned to this election
 * Returns voter data joined from the global voters table + has_voted status
 */
export async function GET(req: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const block = await requireSessionAndElectionUnlock(req, id);
    if (block) return block;

    const { voters, error } = await fetchAllElectionAssignmentsWithVotersFlat(id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json(voters);
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

import * as XLSX from "xlsx";

/**
 * POST /api/elections/[id]/voters - assign voter(s) to this election
 * Supports:
 * - JSON: { voter_ids: string[] }
 * - JSON: { assign_all: true } -> assigns all voters from global pool to this election
 * - Multipart FormData: file -> uploads Excel, deduplicates into pool, and assigns to this election
 */
export async function POST(req: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const block = await requireSessionAndElectionUnlock(req, id);
    if (block) return block;

    const contentType = req.headers.get("content-type") || "";

    // ── Direct Excel upload to this election ──
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      if (!file) return NextResponse.json({ error: "No file uploaded" }, { status: 400 });

      const arrayBuffer = await file.arrayBuffer();
      const workbook = XLSX.read(new Uint8Array(arrayBuffer), { type: "array" });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows: Record<string, unknown>[] = XLSX.utils.sheet_to_json(firstSheet, { defval: "" });

      if (rows.length === 0) {
        return NextResponse.json({ error: "Excel file is empty" }, { status: 400 });
      }

      const normalizeKey = (key: string) => key.toLowerCase().trim().replace(/\s+/g, "_");

      const rawVoters = rows.map((row) => {
        const normalized: Record<string, string> = {};
        for (const [key, value] of Object.entries(row)) {
          normalized[normalizeKey(String(key))] = String(value).trim();
        }

        const name =
          normalized["name"] || normalized["full_name"] || normalized["student_name"] || normalized["fullname"] || "";
        const rawMatric =
          normalized["matric"] || normalized["matric_number"] || normalized["matric_no"] || normalized["matriculation_number"] || "";
        const rawEmail =
          normalized["email"] || normalized["email_address"] || normalized["e-mail"] || "";
        const level =
          normalized["level"] || normalized["class"] || normalized["year"] || "";
        const department =
          normalized["department"] || normalized["dept"] || "";
        const explicitConstituency =
          normalized["constituency"] || normalized["constituencies"] || normalized["block_floor"] || normalized["hall_floor"] || normalized["wing"] || "";
        const combinedBlockFloor =
          !explicitConstituency && normalized["block"] && normalized["floor"]
            ? `${normalized["block"]}${normalized["floor"]}`
            : "";
        const constituency = explicitConstituency || combinedBlockFloor || normalized["floor"] || normalized["block"] || "";

        return {
          name: name.trim(),
          matric_number: rawMatric.trim() ? rawMatric.trim().toUpperCase() : null,
          email: rawEmail.trim().toLowerCase(),
          level: level.trim() || null,
          department: department.trim() || null,
          constituency: constituency.trim() || null,
        };
      });

      const validVoters = rawVoters.filter((v) => v.name && v.email);
      if (validVoters.length === 0) {
        return NextResponse.json({ error: "No valid voter rows found" }, { status: 400 });
      }

      // Deduplicate in memory
      const matricMap = new Map<string, number>();
      const emailMap = new Map<string, number>();
      const deduplicatedVoters: typeof validVoters = [];
      let duplicateCount = 0;

      for (const voter of validVoters) {
        let existingIndex: number | undefined;
        if (voter.matric_number && matricMap.has(voter.matric_number)) {
          existingIndex = matricMap.get(voter.matric_number);
        } else if (voter.email && emailMap.has(voter.email)) {
          existingIndex = emailMap.get(voter.email);
        }

        if (existingIndex !== undefined) {
          duplicateCount++;
          const existing = deduplicatedVoters[existingIndex];
          deduplicatedVoters[existingIndex] = {
            ...existing,
            matric_number: existing.matric_number || voter.matric_number,
            level: existing.level || voter.level,
            department: existing.department || voter.department,
            constituency: existing.constituency || voter.constituency,
          };
        } else {
          const newIdx = deduplicatedVoters.length;
          if (voter.matric_number) matricMap.set(voter.matric_number, newIdx);
          if (voter.email) emailMap.set(voter.email, newIdx);
          deduplicatedVoters.push(voter);
        }
      }

      // Upsert into voters pool (handles both matric-bearing rows and email-only rows cleanly)
      const voterIds: string[] = [];
      const withMatric = deduplicatedVoters.filter((v) => Boolean(v.matric_number));
      const emailOnly = deduplicatedVoters.filter((v) => !v.matric_number);

      for (let i = 0; i < withMatric.length; i += 200) {
        const chunk = withMatric.slice(i, i + 200);
        const { data, error } = await supabase
          .from("voters")
          .upsert(chunk, { onConflict: "matric_number" })
          .select("id");
        if (error) return NextResponse.json({ error: error.message }, { status: 500 });
        if (data) voterIds.push(...data.map((r) => r.id));
      }

      if (emailOnly.length > 0) {
        const existingByEmail = new Map<string, { id: string; level: string | null; department: string | null; constituency: string | null }>();
        const emails = emailOnly.map((v) => v.email);
        for (let i = 0; i < emails.length; i += 200) {
          const emailChunk = emails.slice(i, i + 200);
          const { data: existingRows, error: exErr } = await supabase
            .from("voters")
            .select("id, email, level, department, constituency")
            .in("email", emailChunk);
          if (exErr) return NextResponse.json({ error: exErr.message }, { status: 500 });
          for (const row of existingRows || []) {
            if (row.email) existingByEmail.set(String(row.email).toLowerCase(), row);
          }
        }

        const toInsert: typeof emailOnly = [];
        for (const v of emailOnly) {
          const existing = existingByEmail.get(v.email);
          if (existing) {
            voterIds.push(existing.id);
            const patch: Record<string, string> = {};
            if (v.level && !existing.level) patch.level = v.level;
            if (v.department && !existing.department) patch.department = v.department;
            if (v.constituency && !existing.constituency) patch.constituency = v.constituency;
            if (Object.keys(patch).length > 0) {
              await supabase.from("voters").update(patch).eq("id", existing.id);
            }
          } else {
            toInsert.push(v);
          }
        }

        for (let i = 0; i < toInsert.length; i += 200) {
          const chunk = toInsert.slice(i, i + 200);
          const { data, error } = await supabase.from("voters").insert(chunk).select("id");
          if (error) return NextResponse.json({ error: error.message }, { status: 500 });
          if (data) voterIds.push(...data.map((r) => r.id));
        }
      }

      // Assign to this election in batches of 200
      const uniqueIds = Array.from(new Set(voterIds));
      const assignments = uniqueIds.map((vId) => ({ election_id: id, voter_id: vId }));
      let assignedTotal = 0;
      for (let i = 0; i < assignments.length; i += 200) {
        const chunk = assignments.slice(i, i + 200);
        const { data, error } = await supabase
          .from("election_voter_assignments")
          .upsert(chunk, { onConflict: "election_id,voter_id", ignoreDuplicates: true })
          .select("id");
        if (error) return NextResponse.json({ error: error.message }, { status: 500 });
        assignedTotal += data?.length || chunk.length;
      }

      return NextResponse.json({
        imported: deduplicatedVoters.length,
        assigned: assignedTotal,
        duplicates: duplicateCount,
      }, { status: 201 });
    }

    // ── JSON handling (single voter creation+assignment, voter_ids, or assign_all) ──
    const body = await req.json();

    if (body.voter && typeof body.voter === "object") {
      const v = body.voter as Record<string, unknown>;
      const cleanName = String(v.name ?? "").trim();
      const cleanEmail = String(v.email ?? "").trim().toLowerCase();
      const cleanMatric = String(v.matric_number ?? "").trim() ? String(v.matric_number).trim().toUpperCase() : null;
      const cleanLevel = String(v.level ?? "").trim() || null;
      const cleanDept = String(v.department ?? "").trim() || null;
      const cleanConstituency = String(v.constituency ?? "").trim() || null;

      if (!cleanName || !cleanEmail) {
        return NextResponse.json({ error: "Name and email are required" }, { status: 400 });
      }

      // Reuse existing voter by email or matric if already in the global pool
      let voterId: string | null = null;
      const { data: byEmail } = await supabase
        .from("voters")
        .select("id, matric_number")
        .ilike("email", cleanEmail)
        .limit(1)
        .maybeSingle();

      if (byEmail) {
        voterId = byEmail.id;
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (cleanLevel) patch.level = cleanLevel;
        if (cleanDept) patch.department = cleanDept;
        if (cleanConstituency) patch.constituency = cleanConstituency;
        if (cleanMatric && !byEmail.matric_number) patch.matric_number = cleanMatric;
        await supabase.from("voters").update(patch).eq("id", voterId);
      } else if (cleanMatric) {
        const { data: byMatric } = await supabase
          .from("voters")
          .select("id")
          .eq("matric_number", cleanMatric)
          .limit(1)
          .maybeSingle();

        if (byMatric) {
          return NextResponse.json(
            { error: `A voter with matric number ${cleanMatric} already exists with a different email.` },
            { status: 409 }
          );
        }
      }

      if (!voterId) {
        const { data: inserted, error: insErr } = await supabase
          .from("voters")
          .insert({
            name: cleanName,
            matric_number: cleanMatric,
            email: cleanEmail,
            level: cleanLevel,
            department: cleanDept,
            constituency: cleanConstituency,
          })
          .select("id")
          .single();

        if (insErr) {
          return NextResponse.json({ error: insErr.message }, { status: 500 });
        }
        voterId = inserted.id;
      }

      const markAccredited = Boolean(body.is_accredited ?? v.is_accredited);
      const nowIso = new Date().toISOString();

      const { error: assignErr } = await supabase
        .from("election_voter_assignments")
        .upsert(
          [
            markAccredited
              ? { election_id: id, voter_id: voterId, is_accredited: true, accredited_at: nowIso }
              : { election_id: id, voter_id: voterId },
          ],
          { onConflict: "election_id,voter_id", ignoreDuplicates: true }
        );
      if (assignErr) return NextResponse.json({ error: assignErr.message }, { status: 500 });

      if (markAccredited) {
        await supabase
          .from("election_voter_assignments")
          .update({ is_accredited: true, accredited_at: nowIso })
          .eq("election_id", id)
          .eq("voter_id", voterId);
      }

      return NextResponse.json({ voter_id: voterId, assigned: 1, is_accredited: markAccredited }, { status: 201 });
    }

    if (body.assign_all) {
      // Fetch all voters in the pool past the 1,000 row cap using loop pagination
      const allVoterIds: string[] = [];
      let from = 0;
      for (;;) {
        const { data, error } = await supabase
          .from("voters")
          .select("id")
          .order("id", { ascending: true })
          .range(from, from + 999);

        if (error) return NextResponse.json({ error: error.message }, { status: 500 });
        const batch = data || [];
        allVoterIds.push(...batch.map((b) => b.id));
        if (batch.length < 1000) break;
        from += 1000;
      }

      const assignments = allVoterIds.map((vId) => ({
        election_id: id,
        voter_id: vId,
      }));

      let assignedTotal = 0;
      for (let i = 0; i < assignments.length; i += 200) {
        const chunk = assignments.slice(i, i + 200);
        const { data, error } = await supabase
          .from("election_voter_assignments")
          .upsert(chunk, { onConflict: "election_id,voter_id" })
          .select("id");

        if (error) return NextResponse.json({ error: error.message }, { status: 500 });
        assignedTotal += data?.length || chunk.length;
      }

      return NextResponse.json({ assigned: assignedTotal }, { status: 201 });
    }

    const voterIds: string[] = body.voter_ids || [];
    const uniqueVoterIds = Array.from(new Set(voterIds));
    if (uniqueVoterIds.length === 0) {
      return NextResponse.json({ error: "No voter IDs provided" }, { status: 400 });
    }

    const assignments = uniqueVoterIds.map((voterId) => ({
      election_id: id,
      voter_id: voterId,
    }));

    // Chunk assignments into batches of 200
    const BATCH_SIZE = 200;
    let assignedTotal = 0;

    for (let i = 0; i < assignments.length; i += BATCH_SIZE) {
      const chunk = assignments.slice(i, i + BATCH_SIZE);
      const { data, error } = await supabase
        .from("election_voter_assignments")
        .upsert(chunk, { onConflict: "election_id,voter_id" })
        .select("id");

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      assignedTotal += data?.length || chunk.length;
    }

    return NextResponse.json({ assigned: assignedTotal }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * DELETE /api/elections/[id]/voters - unassign voter(s) from this election
 *
 * Query params:
 *   voter_id  – single voter to unassign
 *   clear     – "true" to unassign all voters
 */
export async function DELETE(req: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const block = await requireSessionAndElectionUnlock(req, id);
    if (block) return block;
    const { searchParams } = new URL(req.url);
    const voterId = searchParams.get("voter_id");
    const clearAll = searchParams.get("clear") === "true";

    if (clearAll) {
      const { error } = await supabase.from("election_voter_assignments").delete().eq("election_id", id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ success: true, message: "All voters unassigned" });
    }

    if (!voterId) return NextResponse.json({ error: "voter_id or clear=true required" }, { status: 400 });

    const { error } = await supabase
      .from("election_voter_assignments")
      .delete()
      .eq("election_id", id)
      .eq("voter_id", voterId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * PATCH /api/elections/[id]/voters
 * Supports:
 *   1. Direct voter detail edit: { voter: { id, name, email, matric_number?, level?, department?, constituency? } }
 *   2. Bulk accreditation: { accredit_all: true }
 *   3. Single accreditation toggle: { voter_id: string, is_accredited: boolean }
 */
export async function PATCH(req: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const block = await requireSessionAndElectionUnlock(req, id);
    if (block) return block;

    const body = await req.json();

    if (body.voter && typeof body.voter === "object") {
      const v = body.voter as Record<string, unknown>;
      const editVoterId = String(v.id ?? v.voter_id ?? "").trim();
      const cleanName = String(v.name ?? "").trim();
      const cleanEmail = String(v.email ?? "").trim().toLowerCase();
      const cleanMatric = String(v.matric_number ?? "").trim()
        ? String(v.matric_number).trim().toUpperCase()
        : null;
      const cleanLevel = String(v.level ?? "").trim() || null;
      const cleanDept = String(v.department ?? "").trim() || null;
      const cleanConstituency = String(v.constituency ?? "").trim() || null;

      if (!editVoterId) {
        return NextResponse.json({ error: "Voter ID is required" }, { status: 400 });
      }
      if (!cleanName || !cleanEmail) {
        return NextResponse.json({ error: "Name and email are required" }, { status: 400 });
      }

      // Ensure voter is assigned to this election
      const { data: assignedRow } = await supabase
        .from("election_voter_assignments")
        .select("id")
        .eq("election_id", id)
        .eq("voter_id", editVoterId)
        .maybeSingle();
      if (!assignedRow) {
        return NextResponse.json({ error: "Voter is not assigned to this election" }, { status: 404 });
      }

      // Check email conflict with another voter
      const { data: emailConflict } = await supabase
        .from("voters")
        .select("id")
        .ilike("email", cleanEmail)
        .neq("id", editVoterId)
        .limit(1)
        .maybeSingle();
      if (emailConflict) {
        return NextResponse.json({ error: "Another voter already uses this email address" }, { status: 409 });
      }

      // Check matric conflict with another voter
      if (cleanMatric) {
        const { data: matricConflict } = await supabase
          .from("voters")
          .select("id")
          .eq("matric_number", cleanMatric)
          .neq("id", editVoterId)
          .limit(1)
          .maybeSingle();
        if (matricConflict) {
          return NextResponse.json({ error: "Another voter already uses this matric number" }, { status: 409 });
        }
      }

      const { data: updated, error: updErr } = await supabase
        .from("voters")
        .update({
          name: cleanName,
          email: cleanEmail,
          matric_number: cleanMatric,
          level: cleanLevel,
          department: cleanDept,
          constituency: cleanConstituency,
          updated_at: new Date().toISOString(),
        })
        .eq("id", editVoterId)
        .select("id, name, email, matric_number, level, department, constituency")
        .single();

      if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });
      return NextResponse.json({ success: true, voter: updated });
    }

    if (body.accredit_all === true) {
      const now = new Date().toISOString();
      const { error } = await supabase
        .from("election_voter_assignments")
        .update({ is_accredited: true, accredited_at: now })
        .eq("election_id", id)
        .eq("is_accredited", false);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ success: true });
    }

    const voterId = typeof body.voter_id === "string" ? body.voter_id.trim() : "";
    if (!voterId || typeof body.is_accredited !== "boolean") {
      return NextResponse.json({ error: "voter_id and boolean is_accredited are required" }, { status: 400 });
    }

    const { error } = await supabase
      .from("election_voter_assignments")
      .update({
        is_accredited: body.is_accredited,
        accredited_at: body.is_accredited ? new Date().toISOString() : null,
      })
      .eq("election_id", id)
      .eq("voter_id", voterId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true, is_accredited: body.is_accredited });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

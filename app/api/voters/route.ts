import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import * as XLSX from "xlsx";

/**
 * GET /api/voters - list all voters with optional search + filter
 *
 * Query params:
 *   search  – text search across name, matric, email
 *   level   – filter by level
 *   limit   – pagination limit (default 500)
 *   offset  – pagination offset (default 0)
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim() || "";
    const level = searchParams.get("level")?.trim() || "";
    const rawLimit = searchParams.get("limit");
    const isAll = searchParams.get("all") === "true" || rawLimit === "all" || rawLimit === "-1";
    const limit = isAll ? 50000 : Math.min(parseInt(rawLimit || "500", 10), 50000);
    const offset = parseInt(searchParams.get("offset") || "0", 10);

    const rows: Record<string, unknown>[] = [];
    let currentOffset = offset;
    let totalCount: number | null = null;

    while (rows.length < limit) {
      const batchSize = Math.min(limit - rows.length, 1000);
      let query = supabase
        .from("voters")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false });

      if (level) {
        query = query.eq("level", level);
      }

      if (search) {
        query = query.or(`name.ilike.%${search}%,matric_number.ilike.%${search}%,email.ilike.%${search}%`);
      }

      const res = await query.range(currentOffset, currentOffset + batchSize - 1);
      if (res.error) return NextResponse.json({ error: res.error.message }, { status: 500 });

      if (totalCount === null && typeof res.count === "number") {
        totalCount = res.count;
      }

      const batch = res.data || [];
      rows.push(...batch);
      if (batch.length < batchSize) break;
      currentOffset += batch.length;
    }

    return NextResponse.json({ voters: rows, total: totalCount ?? rows.length });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * POST /api/voters - add voter(s) to the global pool
 *
 * If Content-Type is multipart/form-data → expects an Excel file
 * If Content-Type is application/json → expects a single voter object
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const contentType = req.headers.get("content-type") || "";

    // ── Single voter (JSON) ──
    if (contentType.includes("application/json")) {
      const body = await req.json();

      if (!body.name?.trim() || !body.email?.trim()) {
        return NextResponse.json({ error: "Name and email are required" }, { status: 400 });
      }

      const { data, error } = await supabase
        .from("voters")
        .insert({
          name: body.name.trim(),
          matric_number: body.matric_number?.trim() || null,
          email: body.email.trim(),
          level: body.level?.trim() || null,
          department: body.department?.trim() || null,
        })
        .select()
        .single();

      if (error) {
        if (error.message.includes("duplicate key") || error.message.includes("unique")) {
          return NextResponse.json({ error: "A voter with this matric number already exists" }, { status: 409 });
        }
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      return NextResponse.json(data, { status: 201 });
    }

    // ── Excel upload (multipart/form-data) ──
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

    // Normalize headers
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

      const cleanName = name.trim();
      const cleanEmail = rawEmail.trim().toLowerCase();
      const cleanMatric = rawMatric.trim() ? rawMatric.trim().toUpperCase() : null;
      const cleanLevel = level.trim() || null;
      const cleanDept = department.trim() || null;

      return {
        name: cleanName,
        matric_number: cleanMatric,
        email: cleanEmail,
        level: cleanLevel,
        department: cleanDept,
      };
    });

    // Filter out rows with missing required fields
    const validVoters = rawVoters.filter((v) => v.name && v.email);
    const skippedMissing = rawVoters.length - validVoters.length;

    if (validVoters.length === 0) {
      return NextResponse.json(
        {
          error: "No valid rows found. Ensure columns include at least: name and email (matric number is optional)",
          skipped: rawVoters.length,
        },
        { status: 400 }
      );
    }

    // In-memory deduplication to prevent PostgreSQL error:
    // "ON CONFLICT DO UPDATE command cannot affect row a second time"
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
        };
        if (voter.matric_number && !existing.matric_number) {
          matricMap.set(voter.matric_number, existingIndex);
        }
      } else {
        const newIndex = deduplicatedVoters.length;
        if (voter.matric_number) matricMap.set(voter.matric_number, newIndex);
        if (voter.email) emailMap.set(voter.email, newIndex);
        deduplicatedVoters.push(voter);
      }
    }

    // Process in batches of 200 to prevent payload limits and connection timeouts
    const BATCH_SIZE = 200;
    let importedTotal = 0;

    for (let i = 0; i < deduplicatedVoters.length; i += BATCH_SIZE) {
      const chunk = deduplicatedVoters.slice(i, i + BATCH_SIZE);
      const { data, error } = await supabase
        .from("voters")
        .upsert(chunk, { onConflict: "matric_number" })
        .select("id");

      if (error) {
        console.error("Error upserting voters chunk:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      importedTotal += data?.length || chunk.length;
    }

    return NextResponse.json({
      imported: importedTotal,
      skipped: skippedMissing,
      duplicates: duplicateCount,
      total_rows: rows.length,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * PATCH /api/voters - edit a single voter
 * Body: { id, name?, matric_number?, email?, level?, department? }
 */
export async function PATCH(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json();
    if (!body.id) return NextResponse.json({ error: "Voter id is required" }, { status: 400 });

    const name = body.name !== undefined ? String(body.name).trim() : undefined;
    const matric = body.matric_number !== undefined ? (String(body.matric_number).trim() || null) : undefined;
    const email = body.email !== undefined ? String(body.email).trim() : undefined;

    if (name !== undefined && !name) {
      return NextResponse.json({ error: "Name cannot be empty" }, { status: 400 });
    }
    if (email !== undefined && !email) {
      return NextResponse.json({ error: "Email cannot be empty" }, { status: 400 });
    }

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (name !== undefined) updates.name = name;
    if (matric !== undefined) updates.matric_number = matric;
    if (email !== undefined) updates.email = email;
    if (body.level !== undefined) updates.level = body.level?.trim() || null;
    if (body.department !== undefined) updates.department = body.department?.trim() || null;

    const { data, error } = await supabase
      .from("voters")
      .update(updates)
      .eq("id", body.id)
      .select()
      .single();

    if (error) {
      if (error.message.includes("duplicate key") || error.message.includes("unique")) {
        return NextResponse.json({ error: "A voter with this matric number already exists" }, { status: 409 });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * DELETE /api/voters - delete voter(s) from the global pool
 *
 * Query params:
 *   id    – single voter id to delete
 *   ids   – comma-separated voter ids for bulk delete
 */
export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const singleId = searchParams.get("id");
    const bulkIds = searchParams.get("ids");

    async function deleteVotersByIds(idList: string[]) {
      const { error: otpErr } = await supabase.from("voter_otps").delete().in("voter_id", idList);
      if (otpErr) return otpErr;
      const { error: assignErr } = await supabase.from("election_voter_assignments").delete().in("voter_id", idList);
      if (assignErr) return assignErr;
      const { error: voterErr } = await supabase.from("voters").delete().in("id", idList);
      return voterErr;
    }

    if (bulkIds) {
      const idList = bulkIds.split(",").map((s) => s.trim()).filter(Boolean);
      if (idList.length === 0) return NextResponse.json({ error: "No ids provided" }, { status: 400 });

      const error = await deleteVotersByIds(idList);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ success: true, deleted: idList.length });
    }

    if (singleId) {
      const error = await deleteVotersByIds([singleId]);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "id or ids parameter required" }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

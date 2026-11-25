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
    const constituency = (searchParams.get("constituency") || searchParams.get("floor"))?.trim() || "";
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

      if (constituency) {
        query = query.eq("constituency", constituency);
      }

      if (search) {
        query = query.or(`name.ilike.%${search}%,matric_number.ilike.%${search}%,email.ilike.%${search}%,constituency.ilike.%${search}%`);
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

      const cleanName = String(body.name).trim();
      const cleanEmail = String(body.email).trim().toLowerCase();
      const cleanMatric = body.matric_number?.trim() ? String(body.matric_number).trim().toUpperCase() : null;

      // 1. Check if email is already in use by another voter
      const { data: existingEmail } = await supabase
        .from("voters")
        .select("id, matric_number, name")
        .ilike("email", cleanEmail)
        .limit(1)
        .maybeSingle();

      if (existingEmail) {
        return NextResponse.json(
          { error: `A voter with this email already exists (Matric: ${existingEmail.matric_number || "None"})` },
          { status: 409 }
        );
      }

      // 2. Check if matric number is already in use
      if (cleanMatric) {
        const { data: existingMatric } = await supabase
          .from("voters")
          .select("id, email, name")
          .eq("matric_number", cleanMatric)
          .limit(1)
          .maybeSingle();

        if (existingMatric) {
          return NextResponse.json(
            { error: `A voter with matric number ${cleanMatric} already exists` },
            { status: 409 }
          );
        }
      }

      const { data, error } = await supabase
        .from("voters")
        .insert({
          name: cleanName,
          matric_number: cleanMatric,
          email: cleanEmail,
          level: body.level?.trim() || null,
          department: body.department?.trim() || null,
          constituency: (body.constituency ?? body.floor)?.trim() || null,
        })
        .select()
        .single();

      if (error) {
        if (error.message.includes("duplicate key") || error.message.includes("unique")) {
          return NextResponse.json({ error: "A voter with this matric number or email already exists" }, { status: 409 });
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
      const explicitConstituency =
        normalized["constituency"] || normalized["constituencies"] || normalized["block_floor"] || normalized["hall_floor"] || normalized["wing"] || "";
      const combinedBlockFloor =
        !explicitConstituency && normalized["block"] && normalized["floor"]
          ? `${normalized["block"]}${normalized["floor"]}`
          : "";
      const constituency = explicitConstituency || combinedBlockFloor || normalized["floor"] || normalized["block"] || "";

      const cleanName = name.trim();
      const cleanEmail = rawEmail.trim().toLowerCase();
      const cleanMatric = rawMatric.trim() ? rawMatric.trim().toUpperCase() : null;
      const cleanLevel = level.trim() || null;
      const cleanDept = department.trim() || null;
      const cleanConstituency = constituency.trim() || null;

      return {
        name: cleanName,
        matric_number: cleanMatric,
        email: cleanEmail,
        level: cleanLevel,
        department: cleanDept,
        constituency: cleanConstituency,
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

    // 1. Intra-batch validation: detect if different matric numbers share the same email
    const emailToEntries = new Map<string, { matric: string | null; name: string }[]>();
    for (const v of validVoters) {
      const list = emailToEntries.get(v.email) || [];
      list.push({ matric: v.matric_number, name: v.name });
      emailToEntries.set(v.email, list);
    }

    const intraConflicts: string[] = [];
    for (const [email, entries] of emailToEntries.entries()) {
      if (entries.length > 1) {
        const uniqueMatrics = [...new Set(entries.map((e) => e.matric || "(no matric)"))];
        if (uniqueMatrics.length > 1) {
          intraConflicts.push(`Email "${email}" is assigned to different matric numbers in file: ${uniqueMatrics.join(", ")}`);
        }
      }
    }

    if (intraConflicts.length > 0) {
      return NextResponse.json(
        {
          error: `Duplicate email conflict in uploaded file:\n${intraConflicts.slice(0, 5).join("\n")}${intraConflicts.length > 5 ? `\n...and ${intraConflicts.length - 5} more` : ""}`,
        },
        { status: 400 }
      );
    }

    // 2. Intra-batch deduplication: if exact duplicate matric/email rows exist in file, keep latest row
    const matricMap = new Map<string, number>();
    const emailMap = new Map<string, number>();
    const deduplicatedVoters: typeof validVoters = [];
    let duplicateCount = 0;

    for (const voter of validVoters) {
      let existingIndex: number | undefined;

      if (voter.matric_number && matricMap.has(voter.matric_number)) {
        existingIndex = matricMap.get(voter.matric_number);
      } else if (emailMap.has(voter.email)) {
        existingIndex = emailMap.get(voter.email);
      }

      if (existingIndex !== undefined) {
        duplicateCount++;
        const existing = deduplicatedVoters[existingIndex];
        deduplicatedVoters[existingIndex] = {
          name: voter.name || existing.name,
          matric_number: voter.matric_number || existing.matric_number,
          email: voter.email || existing.email,
          level: voter.level || existing.level,
          department: voter.department || existing.department,
          constituency: voter.constituency || existing.constituency,
        };
        if (voter.matric_number && !existing.matric_number) {
          matricMap.set(voter.matric_number, existingIndex);
        }
      } else {
        const newIndex = deduplicatedVoters.length;
        if (voter.matric_number) matricMap.set(voter.matric_number, newIndex);
        emailMap.set(voter.email, newIndex);
        deduplicatedVoters.push(voter);
      }
    }

    // 3. Database-level validation: check if uploaded emails already belong to a DIFFERENT voter in DB
    const allEmails = deduplicatedVoters.map((v) => v.email);
    const dbEmailConflicts: string[] = [];
    const EMAIL_CHUNK = 500;

    for (let i = 0; i < allEmails.length; i += EMAIL_CHUNK) {
      const emailChunk = allEmails.slice(i, i + EMAIL_CHUNK);
      const { data: existingVoters, error: queryErr } = await supabase
        .from("voters")
        .select("id, matric_number, email, name")
        .in("email", emailChunk);

      if (queryErr) {
        console.error("Error querying existing voters by email:", queryErr);
        return NextResponse.json({ error: queryErr.message }, { status: 500 });
      }

      if (existingVoters && existingVoters.length > 0) {
        const dbEmailMap = new Map(existingVoters.map((ev) => [ev.email.toLowerCase(), ev]));
        for (const v of deduplicatedVoters) {
          const match = dbEmailMap.get(v.email.toLowerCase());
          if (match) {
            const matchMatric = match.matric_number ? String(match.matric_number).toUpperCase() : null;
            const uploadMatric = v.matric_number ? String(v.matric_number).toUpperCase() : null;
            if (matchMatric !== uploadMatric) {
              dbEmailConflicts.push(
                `Email "${v.email}" is already registered to voter with matric ${match.matric_number || "(none)"}`
              );
            }
          }
        }
      }
    }

    if (dbEmailConflicts.length > 0) {
      return NextResponse.json(
        {
          error: `Email conflicts with existing voters:\n${dbEmailConflicts.slice(0, 5).join("\n")}${dbEmailConflicts.length > 5 ? `\n...and ${dbEmailConflicts.length - 5} more` : ""}`,
        },
        { status: 409 }
      );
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
    const matric = body.matric_number !== undefined ? (String(body.matric_number).trim() ? String(body.matric_number).trim().toUpperCase() : null) : undefined;
    const email = body.email !== undefined ? String(body.email).trim().toLowerCase() : undefined;

    if (name !== undefined && !name) {
      return NextResponse.json({ error: "Name cannot be empty" }, { status: 400 });
    }
    if (email !== undefined && !email) {
      return NextResponse.json({ error: "Email cannot be empty" }, { status: 400 });
    }

    // Check if new email is in use by another voter
    if (email !== undefined) {
      const { data: conflictEmail } = await supabase
        .from("voters")
        .select("id, matric_number")
        .ilike("email", email)
        .neq("id", body.id)
        .limit(1)
        .maybeSingle();

      if (conflictEmail) {
        return NextResponse.json(
          { error: `This email address is already in use by another voter (Matric: ${conflictEmail.matric_number || "None"})` },
          { status: 409 }
        );
      }
    }

    // Check if new matric is in use by another voter
    if (matric !== undefined && matric) {
      const { data: conflictMatric } = await supabase
        .from("voters")
        .select("id")
        .eq("matric_number", matric)
        .neq("id", body.id)
        .limit(1)
        .maybeSingle();

      if (conflictMatric) {
        return NextResponse.json(
          { error: `A voter with matric number ${matric} already exists` },
          { status: 409 }
        );
      }
    }

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (name !== undefined) updates.name = name;
    if (matric !== undefined) updates.matric_number = matric;
    if (email !== undefined) updates.email = email;
    if (body.level !== undefined) updates.level = body.level?.trim() || null;
    if (body.department !== undefined) updates.department = body.department?.trim() || null;
    if (body.constituency !== undefined || body.floor !== undefined) {
      updates.constituency = (body.constituency ?? body.floor)?.trim() || null;
    }

    const { data, error } = await supabase
      .from("voters")
      .update(updates)
      .eq("id", body.id)
      .select()
      .single();

    if (error) {
      if (error.message.includes("duplicate key") || error.message.includes("unique")) {
        return NextResponse.json({ error: "A voter with this matric number or email already exists" }, { status: 409 });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json(data);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * DELETE /api/voters - delete voter(s) from the global pool
 * Accepts JSON body: { id?: string, ids?: string[] } or query params: ?id= / ?ids=
 */
export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    let idList: string[] = [];

    // Check body if JSON
    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      try {
        const body = await req.json();
        if (body.ids && Array.isArray(body.ids)) {
          idList = body.ids.map(String).map((s: string) => s.trim()).filter(Boolean);
        } else if (body.id) {
          idList = [String(body.id).trim()].filter(Boolean);
        }
      } catch {}
    }

    // Fallback to URL search parameters
    if (idList.length === 0) {
      const { searchParams } = new URL(req.url);
      const singleId = searchParams.get("id");
      const bulkIds = searchParams.get("ids");
      if (bulkIds) {
        idList = bulkIds.split(",").map((s) => s.trim()).filter(Boolean);
      } else if (singleId) {
        idList = [singleId.trim()].filter(Boolean);
      }
    }

    if (idList.length === 0) {
      return NextResponse.json({ error: "Voter id or ids parameter required" }, { status: 400 });
    }

    // Batch chunking to avoid PostgREST URI limits and query timeouts
    const CHUNK_SIZE = 100;
    let totalDeleted = 0;

    for (let i = 0; i < idList.length; i += CHUNK_SIZE) {
      const chunk = idList.slice(i, i + CHUNK_SIZE);

      const { error: otpErr } = await supabase.from("voter_otps").delete().in("voter_id", chunk);
      if (otpErr) {
        console.error("Error deleting voter_otps:", otpErr);
        return NextResponse.json({ error: otpErr.message }, { status: 500 });
      }

      const { error: assignErr } = await supabase.from("election_voter_assignments").delete().in("voter_id", chunk);
      if (assignErr) {
        console.error("Error deleting election_voter_assignments:", assignErr);
        return NextResponse.json({ error: assignErr.message }, { status: 500 });
      }

      const { data: delData, error: voterErr } = await supabase.from("voters").delete().in("id", chunk).select("id");
      if (voterErr) {
        console.error("Error deleting voters:", voterErr);
        return NextResponse.json({ error: voterErr.message }, { status: 500 });
      }

      totalDeleted += delData?.length ?? chunk.length;
    }

    return NextResponse.json({ success: true, deleted: totalDeleted });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

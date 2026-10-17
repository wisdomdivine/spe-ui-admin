import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

/**
 * GET /api/guest/email-analytics
 *
 * Returns email campaign analytics from guest_email_queue, guest_email_opens, guest_email_clicks
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const source = searchParams.get("source");
    const batchId = searchParams.get("batch_id");
    const days = parseInt(searchParams.get("days") || "30", 10);
    const since = new Date(Date.now() - days * 86400000).toISOString();

    // 1a. Fetch from guest_email_queue with pagination
    type EmailQueueRow = {
      id: string;
      batch_id: string;
      subject: string;
      source: string;
      status: string;
      to_email: string;
      created_at: string;
      sent_at: string | null;
      error: string | null;
      _sourceTable?: "guest" | "main";
    };

    const emails: EmailQueueRow[] = [];
    let from = 0;
    const PAGE_SIZE = 1000;

    for (;;) {
      let query = supabase
        .from("guest_email_queue")
        .select("id, batch_id, subject, source, status, to_email, created_at, sent_at, error")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .range(from, from + PAGE_SIZE - 1);

      if (source) query = query.eq("source", source);
      if (batchId) query = query.eq("batch_id", batchId);

      const { data, error } = await query;
      if (error) throw new Error(error.message);
      const batch = ((data || []) as EmailQueueRow[]).map((r) => ({ ...r, _sourceTable: "guest" as const }));
      emails.push(...batch);
      if (batch.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }

    // 1b. Also fetch any guest campaigns sent via main email_queue (source starting with 'guest')
    let fromMain = 0;
    for (;;) {
      let query = supabase
        .from("email_queue")
        .select("id, batch_id, subject, source, status, to_email, created_at, sent_at, error")
        .gte("created_at", since)
        .ilike("source", "guest%")
        .order("created_at", { ascending: false })
        .range(fromMain, fromMain + PAGE_SIZE - 1);

      if (source) query = query.eq("source", source);
      if (batchId) query = query.eq("batch_id", batchId);

      const { data, error } = await query;
      if (error) {
        console.warn("Could not query guest emails from email_queue:", error.message);
        break;
      }
      const batch = ((data || []) as EmailQueueRow[]).map((r) => ({ ...r, _sourceTable: "main" as const }));
      emails.push(...batch);
      if (batch.length < PAGE_SIZE) break;
      fromMain += PAGE_SIZE;
    }

    if (emails.length === 0) {
      return NextResponse.json({ campaigns: [], totals: getEmptyTotals(), daily: [] });
    }

    // 2. Fetch opens and clicks in safe chunks of 200 IDs
    const guestIds = emails.filter((e) => e._sourceTable === "guest").map((e) => e.id);
    const mainIds = emails.filter((e) => e._sourceTable === "main").map((e) => e.id);
    const opens: { queue_id: string; opened_at: string }[] = [];
    const clicks: { queue_id: string; url: string; clicked_at: string }[] = [];
    const CHUNK_SIZE = 200;

    for (let i = 0; i < guestIds.length; i += CHUNK_SIZE) {
      const chunk = guestIds.slice(i, i + CHUNK_SIZE);
      const [opensRes, clicksRes] = await Promise.all([
        supabase.from("guest_email_opens").select("queue_id, opened_at").in("queue_id", chunk),
        supabase.from("guest_email_clicks").select("queue_id, url, clicked_at").in("queue_id", chunk),
      ]);
      if (opensRes.data) opens.push(...opensRes.data);
      if (clicksRes.data) clicks.push(...clicksRes.data);
    }

    for (let i = 0; i < mainIds.length; i += CHUNK_SIZE) {
      const chunk = mainIds.slice(i, i + CHUNK_SIZE);
      const [opensRes, clicksRes] = await Promise.all([
        supabase.from("email_opens").select("queue_id, opened_at").in("queue_id", chunk),
        supabase.from("email_clicks").select("queue_id, url, clicked_at").in("queue_id", chunk),
      ]);
      if (opensRes.data) opens.push(...opensRes.data);
      if (clicksRes.data) clicks.push(...clicksRes.data);
    }


    // ── 4. Build per-campaign stats ──
    const opensMap = new Map<string, number>();
    const uniqueOpensMap = new Map<string, Set<string>>();
    for (const o of opens || []) {
      opensMap.set(o.queue_id, (opensMap.get(o.queue_id) || 0) + 1);
      if (!uniqueOpensMap.has(o.queue_id)) uniqueOpensMap.set(o.queue_id, new Set());
      uniqueOpensMap.get(o.queue_id)!.add(o.queue_id);
    }

    const clicksMap = new Map<string, number>();
    const clickUrlsMap = new Map<string, Map<string, number>>();
    for (const c of clicks || []) {
      clicksMap.set(c.queue_id, (clicksMap.get(c.queue_id) || 0) + 1);
      if (!clickUrlsMap.has(c.queue_id)) clickUrlsMap.set(c.queue_id, new Map());
      const urlMap = clickUrlsMap.get(c.queue_id)!;
      urlMap.set(c.url, (urlMap.get(c.url) || 0) + 1);
    }

    const batchGroups = new Map<
      string,
      {
        batch_id: string;
        subject: string;
        source: string;
        created_at: string;
        total: number;
        sent: number;
        failed: number;
        pending: number;
        opens: number;
        uniqueOpens: number;
        clicks: number;
        topLinks: { url: string; count: number }[];
        failedDeliveries: { id: string; to_email: string; error: string | null }[];
      }
    >();

    for (const e of emails) {
      if (!batchGroups.has(e.batch_id)) {
        batchGroups.set(e.batch_id, {
          batch_id: e.batch_id,
          subject: e.subject,
          source: e.source,
          created_at: e.created_at,
          total: 0,
          sent: 0,
          failed: 0,
          pending: 0,
          opens: 0,
          uniqueOpens: 0,
          clicks: 0,
          topLinks: [],
          failedDeliveries: [],
        });
      }

      const group = batchGroups.get(e.batch_id)!;
      group.total++;
      if (e.status === "sent") group.sent++;
      else if (e.status === "failed") {
        group.failed++;
        group.failedDeliveries.push({
          id: e.id,
          to_email: e.to_email,
          error: typeof e.error === "string" ? e.error : null,
        });
      } else group.pending++;

      group.opens += opensMap.get(e.id) || 0;
      if (uniqueOpensMap.has(e.id)) group.uniqueOpens++;
      group.clicks += clicksMap.get(e.id) || 0;
    }

    for (const [batchId, group] of batchGroups) {
      const batchEmails = emails.filter((e) => e.batch_id === batchId);
      const linkCounts = new Map<string, number>();
      for (const e of batchEmails) {
        const urlMap = clickUrlsMap.get(e.id);
        if (urlMap) {
          for (const [url, count] of urlMap) {
            linkCounts.set(url, (linkCounts.get(url) || 0) + count);
          }
        }
      }
      group.topLinks = [...linkCounts.entries()]
        .map(([url, count]) => ({ url, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);
    }

    const campaigns = [...batchGroups.values()].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    const totals = {
      totalSent: campaigns.reduce((s, c) => s + c.sent, 0),
      totalFailed: campaigns.reduce((s, c) => s + c.failed, 0),
      totalPending: campaigns.reduce((s, c) => s + c.pending, 0),
      totalOpens: campaigns.reduce((s, c) => s + c.opens, 0),
      totalUniqueOpens: campaigns.reduce((s, c) => s + c.uniqueOpens, 0),
      totalClicks: campaigns.reduce((s, c) => s + c.clicks, 0),
      totalCampaigns: campaigns.length,
      avgOpenRate:
        campaigns.length > 0
          ? campaigns.reduce((s, c) => s + (c.sent > 0 ? c.uniqueOpens / c.sent : 0), 0) / campaigns.length
          : 0,
      avgClickRate:
        campaigns.length > 0
          ? campaigns.reduce((s, c) => s + (c.sent > 0 ? c.clicks / c.sent : 0), 0) / campaigns.length
          : 0,
    };

    const dailyMap = new Map<string, { sent: number; opens: number; clicks: number }>();
    for (const e of emails) {
      const day = e.created_at.slice(0, 10);
      if (!dailyMap.has(day)) dailyMap.set(day, { sent: 0, opens: 0, clicks: 0 });
      const d = dailyMap.get(day)!;
      if (e.status === "sent") d.sent++;
      d.opens += opensMap.get(e.id) || 0;
      d.clicks += clicksMap.get(e.id) || 0;
    }

    const daily = [...dailyMap.entries()]
      .map(([date, stats]) => ({ date, ...stats }))
      .sort((a, b) => a.date.localeCompare(b.date));

    return NextResponse.json({ campaigns, totals, daily });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to fetch analytics";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * DELETE /api/guest/email-analytics
 *
 * Reset stats:
 * - If batch_id / batch_ids is provided: deletes all queue records, opens, and clicks for the campaign batch(es).
 * - If no batch_id: resets all guest email stats back to zero.
 */
export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let batchIds: string[] = [];
    let isSingle = false;

    // Check JSON body first
    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      try {
        const body = await req.json();
        if (Array.isArray(body?.batch_ids)) {
          batchIds = body.batch_ids.map(String).map((s: string) => s.trim()).filter(Boolean);
        } else if (typeof body?.batch_id === "string" && body.batch_id.trim()) {
          batchIds = [body.batch_id.trim()];
          isSingle = true;
        }
      } catch {}
    }

    // Fallback to URL search parameters
    if (batchIds.length === 0) {
      const { searchParams } = new URL(req.url);
      const bulk = searchParams.get("batch_ids");
      const single = searchParams.get("batch_id");
      if (bulk) {
        batchIds = bulk.split(",").map((s) => s.trim()).filter(Boolean);
      } else if (single) {
        batchIds = [single.trim()].filter(Boolean);
        isSingle = true;
      }
    }

    if (batchIds.length > 0) {
      const CHUNK_SIZE = 50;
      let totalDeleted = 0;
      for (let i = 0; i < batchIds.length; i += CHUNK_SIZE) {
        const chunk = batchIds.slice(i, i + CHUNK_SIZE);
        const [guestRes, mainRes] = await Promise.all([
          supabase.from("guest_email_queue").delete({ count: "exact" }).in("batch_id", chunk),
          supabase.from("email_queue").delete({ count: "exact" }).ilike("source", "guest%").in("batch_id", chunk),
        ]);

        if (guestRes.error) {
          console.error("Error deleting guest_email_queue batch:", guestRes.error);
          throw new Error(guestRes.error.message);
        }
        if (mainRes.error) {
          console.error("Error deleting guest campaign from email_queue:", mainRes.error);
          throw new Error(mainRes.error.message);
        }
        totalDeleted += (guestRes.count ?? 0) + (mainRes.count ?? 0);
      }

      return NextResponse.json({
        success: true,
        message: isSingle ? "Campaign stats removed." : `Deleted ${batchIds.length} campaign(s).`,
        deleted: totalDeleted,
      });
    }

    // Reset ALL stats back to zero (guest only)
    const [delGuestErr, delMainGuestErr] = await Promise.all([
      supabase.from("guest_email_queue").delete().neq("id", "00000000-0000-0000-0000-000000000000"),
      supabase.from("email_queue").delete().ilike("source", "guest%"),
    ]);

    if (delGuestErr.error) throw new Error(delGuestErr.error.message);
    if (delMainGuestErr.error) throw new Error(delMainGuestErr.error.message);

    return NextResponse.json({ success: true, message: "All email stats reset to zero." });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to delete campaign stats";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function getEmptyTotals() {
  return {
    totalSent: 0,
    totalFailed: 0,
    totalPending: 0,
    totalOpens: 0,
    totalUniqueOpens: 0,
    totalClicks: 0,
    totalCampaigns: 0,
    avgOpenRate: 0,
    avgClickRate: 0,
  };
}

import nodemailer from "nodemailer";
import { Resend } from "resend";
import { supabase } from "@/lib/supabase";

const resendClient = process.env.RESEND_API_KEY
  ? new Resend(process.env.RESEND_API_KEY)
  : null;

function createTransport(config: {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
}) {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    pool: true,
    maxConnections: parseInt(process.env.SMTP_MAX_CONNECTIONS || "3", 10),
    maxMessages: parseInt(process.env.SMTP_MAX_MESSAGES_PER_CONNECTION || "100", 10),
    rateDelta: 1000,
    rateLimit: parseInt(process.env.SMTP_RATE_LIMIT_PER_SECOND || "5", 10),
    connectionTimeout: 60000,
    greetingTimeout: 30000,
    socketTimeout: 60000,
    auth: {
      user: config.user,
      pass: config.pass,
    },
  });
}

const primaryTransporter = createTransport({
  host: process.env.SMTP_HOST || "smtp.hostinger.com",
  port: parseInt(process.env.SMTP_PORT || "465", 10),
  secure: String(process.env.SMTP_SECURE || "true") !== "false",
  user: process.env.SMTP_USER || "info@speui.org",
  pass: process.env.SMTP_PASS || "",
});

const backupHost = process.env.SMTP_BACKUP_HOST || "";
const backupUser = process.env.SMTP_BACKUP_USER || "";
const backupPass = process.env.SMTP_BACKUP_PASS || "";
const backupPort = parseInt(process.env.SMTP_BACKUP_PORT || "587", 10);
const backupSecure = String(process.env.SMTP_BACKUP_SECURE || "false") === "true";

const backupTransporter =
  backupHost && backupUser && backupPass
    ? createTransport({
        host: backupHost,
        port: backupPort,
        secure: backupSecure,
        user: backupUser,
        pass: backupPass,
      })
    : null;

const SMTP_EMAIL = process.env.SMTP_USER || "info@speui.org";
function formatFromAddress(senderName?: string | null): string {
  const clean = (senderName || "SPE-UI").replace(/["\r\n<>]/g, "").trim() || "SPE-UI";
  return `"${clean}" <${SMTP_EMAIL}>`;
}
const FROM_ADDRESS = formatFromAddress("SPE-UI");
const MAX_SEND_RETRIES = Math.max(1, parseInt(process.env.SMTP_MAX_SEND_RETRIES || "3", 10));
const BASE_RETRY_DELAY_MS = Math.max(500, parseInt(process.env.SMTP_RETRY_BASE_DELAY_MS || "1500", 10));
let verifyPromise: Promise<void> | null = null;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runConcurrent<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const i = index++;
      await fn(items[i]);
    }
  });
  await Promise.all(workers);
}


function isTransientSmtpError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : "";
  const code = (err as { code?: string } | undefined)?.code?.toLowerCase() || "";
  const responseCode = (err as { responseCode?: number } | undefined)?.responseCode;

  const transientCodes = new Set([
    "etimedout",
    "esocket",
    "econnreset",
    "econnrefused",
    "ehostunreach",
    "enetunreach",
    "eai_again",
  ]);

  if (transientCodes.has(code)) return true;
  if (typeof responseCode === "number" && [421, 425, 429, 450, 451, 452].includes(responseCode)) return true;

  return (
    msg.includes("timed out") ||
    msg.includes("timeout") ||
    msg.includes("connection closed") ||
    msg.includes("greeting never received") ||
    msg.includes("try again later") ||
    msg.includes("rate limit")
  );
}

async function verifyTransporter() {
  if (!verifyPromise) {
    verifyPromise = primaryTransporter.verify().then(() => undefined).catch((err) => {
      verifyPromise = null;
      throw err;
    });
  }
  return verifyPromise;
}

async function sendMailWithFailover(mailOptions: Record<string, unknown>) {
  if (resendClient) {
    try {
      const toAddresses = Array.isArray(mailOptions.to)
        ? (mailOptions.to as string[])
        : [mailOptions.to as string];

      const res = await resendClient.emails.send({
        from: (mailOptions.from as string) || FROM_ADDRESS,
        to: toAddresses,
        subject: (mailOptions.subject as string) || "",
        html: (mailOptions.html as string) || "",
        text: (mailOptions.text as string) || undefined,
        headers: (mailOptions.headers as Record<string, string>) || undefined,
      });

      if (res.error) {
        throw new Error(res.error.message || "Resend delivery error");
      }
      return;
    } catch (resendErr) {
      console.warn("Resend delivery failed, attempting SMTP failover:", resendErr);
    }
  }

  try {
    await primaryTransporter.sendMail(mailOptions);
  } catch (err) {
    if (!backupTransporter || !isTransientSmtpError(err)) {
      throw err;
    }
    await backupTransporter.sendMail(mailOptions);
  }
}


/**
 * Send a single email via SMTP.
 */
export async function sendEmail({
  to,
  subject,
  html,
  text,
}: {
  to: string;
  subject: string;
  html: string;
  text?: string;
}) {
  await sendMailWithFailover({
    from: FROM_ADDRESS,
    to,
    subject,
    html,
    ...(text ? { text } : {}),
  });
}

/* ═══════════════════════════════════════════════════════
   QUEUE-BASED EMAIL SYSTEM
   ═══════════════════════════════════════════════════════ */

export function buildAccreditationEmailHtml({
  electionTitle,
  voterName,
  accreditationUrl,
  brandName = "SPE-UI Electoral Committee",
  accentColor = "#2563eb",
}: {
  electionTitle: string;
  voterName: string;
  accreditationUrl: string;
  brandName?: string;
  accentColor?: string;
}): string {
  const esc = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const safeTitle = esc(electionTitle);
  const safeName = esc(voterName || "Voter");
  const safeBrand = esc(brandName);
  const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(accentColor) ? accentColor : "#2563eb";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Voter Accreditation: ${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f6fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #e5e7eb;">
          <tr>
            <td style="background:${safeColor};padding:28px 32px;color:#ffffff;">
              <p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;opacity:0.85;">${safeBrand}</p>
              <h1 style="margin:0;font-size:22px;font-weight:800;line-height:1.25;">Voter Accreditation Required</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hello <strong>${safeName}</strong>,</p>
              <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#374151;">
                You have been listed as an eligible voter for <strong>${safeTitle}</strong>. To complete your accreditation and unlock access to the voting booth, please click the button below:
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0;">
                <tr>
                  <td align="center" style="border-radius:12px;background:${safeColor};">
                    <a href="${accreditationUrl}" target="_blank" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">
                      Complete Accreditation
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:20px 0 8px;font-size:12px;color:#6b7280;line-height:1.5;">
                If the button does not work, copy and paste this link into your browser:
              </p>
              <p style="margin:0 0 20px;font-size:12px;word-break:break-all;color:${safeColor};">
                <a href="${accreditationUrl}" style="color:${safeColor};">${accreditationUrl}</a>
              </p>
              <hr style="border:none;border-top:1px solid #f3f4f6;margin:24px 0;" />
              <p style="margin:0;font-size:12px;color:#9ca3af;line-height:1.5;">
                This accreditation link is unique to you. Please do not share it with anyone else. Once you click it, your voter profile is immediately accredited for ${safeTitle}.
              </p>
              <p style="margin:14px 0 0;font-size:11px;font-weight:700;color:#9ca3af;">
                Powered by SEMS
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildCustomVotingLinkEmailHtml({
  electionTitle,
  messageBody,
  votingUrl,
  brandName = "SPE-UI Electoral Committee",
}: {
  electionTitle: string;
  messageBody: string;
  votingUrl: string;
  brandName?: string;
}): string {
  const esc = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const safeTitle = esc(electionTitle);
  const safeBrand = esc(brandName);
  const safeUrl = /^https?:\/\//i.test(votingUrl.trim()) ? votingUrl.trim() : "https://speui.org";
  const escapedUrl = esc(safeUrl);
  const clickHereAnchor = `<a href="${escapedUrl}" target="_blank" style="color:#2563EB;text-decoration:underline;font-weight:600;">click here</a>`;

  const formatParagraph = (block: string) => {
    const escaped = esc(block).replace(/\r\n/g, "\n");
    const withTokens = escaped
      .replace(/\{\{VOTING_LINK\}\}/gi, clickHereAnchor)
      .replace(/\{\{CLICK_HERE\}\}/gi, clickHereAnchor)
      .replace(/\{\{VOTING_URL\}\}/gi, `<a href="${escapedUrl}" target="_blank" style="color:#2563EB;text-decoration:underline;">${escapedUrl}</a>`)
      .replace(/\bclick here\b/gi, clickHereAnchor);
    return `<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#1f2937;">${withTokens.replace(/\n/g, "<br />")}</p>`;
  };

  const trimmed = messageBody.trim();
  const paragraphs = trimmed ? trimmed.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean) : [];
  const hasExplicitLink =
    /\{\{VOTING_LINK\}\}|\{\{CLICK_HERE\}\}|\{\{VOTING_URL\}\}|\bclick here\b/i.test(trimmed);

  const renderedParagraphs = [
    ...paragraphs.map(formatParagraph),
    ...(hasExplicitLink
      ? []
      : [`<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#1f2937;">Voting Link: ${clickHereAnchor}</p>`]),
  ].join("\n              ");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#ffffff;padding:28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#ffffff;">
          <tr>
            <td style="padding:0 0 20px;">
              <p style="margin:0;font-size:11px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:#6b7280;">${safeBrand}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 24px;">
              ${renderedParagraphs}
            </td>
          </tr>
          <tr>
            <td style="border-top:1px solid #e5e7eb;padding:18px 0 0;">
              <p style="margin:0;font-size:12px;font-weight:600;color:#9ca3af;">
                Powered by SEMS
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildVotingLinkEmailHtml({
  electionTitle,
  voterName,
  votingUrl,
  authType = "matric",
  scheduleText,
  brandName = "SPE-UI Electoral Committee",
  accentColor = "#2563eb",
}: {
  electionTitle: string;
  voterName: string;
  votingUrl: string;
  authType?: "matric" | "email";
  scheduleText?: string | null;
  brandName?: string;
  accentColor?: string;
}): string {
  const esc = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const safeTitle = esc(electionTitle);
  const safeName = esc(voterName || "Voter");
  const safeBrand = esc(brandName);
  const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(accentColor) ? accentColor : "#2563eb";
  const authMethodLabel = authType === "email" ? "Email Address" : "Matric Number";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Voting Link: ${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f6fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e5e7eb;border-top:4px solid ${safeColor};">
          <tr>
            <td style="padding:26px 32px 20px;border-bottom:1px solid #f1f5f9;">
              <p style="margin:0 0 4px;font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#64748b;">${safeBrand}</p>
              <h1 style="margin:0;font-size:20px;font-weight:800;line-height:1.3;color:#0f172a;">Cast Your Vote</h1>
              <p style="margin:4px 0 0;font-size:14px;font-weight:600;color:${safeColor};">${safeTitle}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;">
              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">Hello <strong>${safeName}</strong>,</p>
              <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#374151;">
                You are eligible to participate in <strong>${safeTitle}</strong>. Click here to access the voting booth and submit your ballot:
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:22px 0;">
                <tr>
                  <td align="center" style="border-radius:12px;background:${safeColor};">
                    <a href="${votingUrl}" target="_blank" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">
                      Click here to Vote
                    </a>
                  </td>
                </tr>
              </table>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
                <tr>
                  <td style="padding:14px 16px;">
                    <p style="margin:0;font-size:11px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:#64748b;">How to Sign In</p>
                    <p style="margin:4px 0 0;font-size:13px;font-weight:600;color:#0f172a;">Enter your ${authMethodLabel}, then verify with the one-time code sent to your email.</p>
                    ${
                      scheduleText
                        ? `<p style="margin:10px 0 0;font-size:11px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:#64748b;">Schedule</p>
                           <p style="margin:4px 0 0;font-size:13px;font-weight:600;color:#0f172a;">${esc(scheduleText)}</p>`
                        : ""
                    }
                  </td>
                </tr>
              </table>
              <p style="margin:18px 0 6px;font-size:12px;color:#6b7280;line-height:1.5;">
                Voting Link: <a href="${votingUrl}" style="color:${safeColor};font-weight:600;text-decoration:underline;">click here</a>
              </p>
              <hr style="border:none;border-top:1px solid #f1f5f9;margin:20px 0;" />
              <p style="margin:0;font-size:12px;color:#94a3b8;line-height:1.5;">
                Powered by SEMS
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Enqueue emails into the email_queue table and return the batch_id.
 * The emails are NOT sent yet - call processQueue() after.
 */
export async function enqueueEmails({
  recipients,
  subject,
  html,
  source,
}: {
  recipients: { id: string; email: string; label?: string; accreditation_url?: string }[];
  subject: string;
  html: string;
  source: string;
}): Promise<{ batchId: string; queued: number }> {
  const batchId = crypto.randomUUID();
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://speui.org";

  const rows = recipients.map((r) => {
    const unsubscribeUrl = `${baseUrl}/api/unsubscribe?id=${r.id}`;
    const personalizedHtml = html
      .replace(/\{\{UNSUBSCRIBE_URL\}\}/g, unsubscribeUrl)
      .replace(/\{\{VOTER_NAME\}\}/g, r.label || "Voter")
      .replace(/\{\{ACCREDITATION_URL\}\}/g, r.accreditation_url || "");

    return {
      to_email: r.email,
      to_id: r.id,
      subject,
      html: personalizedHtml,
      text_body: stripHtmlToText(personalizedHtml),
      source,
      status: "pending" as const,
      batch_id: batchId,
    };
  });

  const BATCH_SIZE = 200;
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const { error } = await supabase.from("email_queue").insert(rows.slice(i, i + BATCH_SIZE));
    if (error) throw new Error(`Failed to enqueue: ${error.message}`);
  }

  return { batchId, queued: rows.length };
}

/**
 * Process pending emails from the queue.
 * Sends up to `limit` emails, marks them sent/failed.
 * Returns counts of what was processed.
 */
export async function processQueue(limit = 50): Promise<{
  sent: number;
  failed: number;
  remaining: number;
}> {
  await verifyTransporter();

  // Recover stale rows that were left in "sending" due to crashed/timeout workers.
  // We use created_at as a fallback timestamp since this table has no updated_at.
  const staleCutoff = new Date(Date.now() - 30 * 60 * 1000).toISOString(); // 30 minutes
  await supabase
    .from("email_queue")
    .update({ status: "pending", error: "Recovered from stale sending state" })
    .eq("status", "sending")
    .lt("created_at", staleCutoff);

  // Atomically claim a batch: update pending → sending AND return claimed rows
  // This eliminates any race window between two concurrent cron calls
  const { data: emails, error } = await supabase.rpc("claim_email_batch", {
    batch_limit: limit,
  });

  if (error) {
    // Fallback: if the RPC doesn't exist yet, use the old select-then-update approach
    if (error.code === "PGRST202") {
      const { data: fallbackEmails, error: fbErr } = await supabase
        .from("email_queue")
        .select("*")
        .eq("status", "pending")
        .order("created_at", { ascending: true })
        .limit(limit);

      if (fbErr) throw new Error(`Queue fetch error: ${fbErr.message}`);
      if (!fallbackEmails || fallbackEmails.length === 0) return { sent: 0, failed: 0, remaining: 0 };

      const fbIds = fallbackEmails.map((e) => e.id);
      await supabase
        .from("email_queue")
        .update({ status: "sending" })
        .in("id", fbIds);

      return sendBatch(fallbackEmails);
    }
    throw new Error(`Queue fetch error: ${error.message}`);
  }

  if (!emails || emails.length === 0) return { sent: 0, failed: 0, remaining: 0 };

  return sendBatch(emails);
}

async function sendBatch(emails: Array<Record<string, string>>): Promise<{
  sent: number;
  failed: number;
  remaining: number;
}> {

  let sent = 0;
  let failed = 0;
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://speui.org";

  await runConcurrent(emails, 3, async (email) => {
    try {
      const unsubscribeUrl = email.to_id
        ? `${baseUrl}/api/unsubscribe?id=${email.to_id}`
        : undefined;

      // ── Inject tracking ──────────────────────────────
      // 1. Rewrite <a href="..."> links for click tracking (skip unsubscribe & mailto links)
      let trackedHtml = email.html.replace(
        /<a\s([^>]*?)href=["']([^"']+)["']([^>]*)>/gi,
        (_match: string, before: string, href: string, after: string) => {
          if (
            href.startsWith("mailto:") ||
            href.includes("/api/unsubscribe") ||
            href.includes("/api/track/")
          ) {
            return `<a ${before}href="${href}"${after}>`;
          }
          const tracked = `${baseUrl}/api/track/click?id=${email.id}&url=${encodeURIComponent(href)}`;
          return `<a ${before}href="${tracked}"${after}>`;
        }
      );

      // 2. Append open-tracking pixel just before </body>
      const pixel = `<img src="${baseUrl}/api/track/open?id=${email.id}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;" />`;
      if (trackedHtml.includes("</body>")) {
        trackedHtml = trackedHtml.replace("</body>", `${pixel}</body>`);
      } else {
        trackedHtml += pixel;
      }

      const headers: Record<string, string> = {};
      if (unsubscribeUrl) {
        headers["List-Unsubscribe"] = `<${unsubscribeUrl}>`;
        headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
      }

      let lastError: unknown = null;
      for (let attempt = 1; attempt <= MAX_SEND_RETRIES; attempt++) {
        try {
          await sendMailWithFailover({
            from: FROM_ADDRESS,
            to: email.to_email,
            subject: email.subject,
            html: trackedHtml,
            text: email.text_body || undefined,
            headers,
          });
          lastError = null;
          break;
        } catch (err) {
          lastError = err;
          const transient = isTransientSmtpError(err);
          if (!transient || attempt >= MAX_SEND_RETRIES) break;
          const backoffMs = BASE_RETRY_DELAY_MS * Math.pow(2, attempt - 1);
          await sleep(backoffMs);
        }
      }

      if (lastError) throw lastError;

      await supabase
        .from("email_queue")
        .update({ status: "sent", sent_at: new Date().toISOString(), error: null })
        .eq("id", email.id);

      sent++;
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "Unknown error";
      await supabase
        .from("email_queue")
        .update({ status: "failed", error: errorMsg })
        .eq("id", email.id);

      failed++;
    }
  });

  // Count remaining pending
  const { count } = await supabase
    .from("email_queue")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");

  return { sent, failed, remaining: count || 0 };
}

/**
 * Reset failed rows for a campaign batch to pending so processQueue can send them again.
 */
export async function retryFailedEmailsForBatch(batchId: string): Promise<{ retried: number }> {
  const { data, error } = await supabase
    .from("email_queue")
    .update({ status: "pending", error: null })
    .eq("batch_id", batchId)
    .eq("status", "failed")
    .select("id");

  if (error) throw new Error(error.message);
  return { retried: data?.length ?? 0 };
}

/**
 * Strip HTML tags to produce a plain-text fallback.
 */
function stripHtmlToText(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/tr>/gi, "\n")
    .replace(/<\/td>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/* ═══════════════════════════════════════════════════════
   GUEST EMAIL QUEUE SYSTEM
   ═══════════════════════════════════════════════════════ */

export async function enqueueGuestEmails({
  recipients,
  subject,
  html,
  source,
}: {
  recipients: { id: string; email: string; label?: string; accreditation_url?: string }[];
  subject: string;
  html: string;
  source: string;
}): Promise<{ batchId: string; queued: number }> {
  const batchId = crypto.randomUUID();
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://speui.org";

  const rows = recipients.map((r) => {
    const unsubscribeUrl = `${baseUrl}/api/unsubscribe?id=${r.id}&guest=1`;
    const personalizedHtml = html
      .replace(/\{\{UNSUBSCRIBE_URL\}\}/g, unsubscribeUrl)
      .replace(/\{\{VOTER_NAME\}\}/g, r.label || "Voter")
      .replace(/\{\{ACCREDITATION_URL\}\}/g, r.accreditation_url || "");

    return {
      to_email: r.email,
      to_name: r.label || null,
      subject,
      html_body: personalizedHtml,
      text_body: stripHtmlToText(personalizedHtml),
      source: source || "guest",
      status: "pending" as const,
      batch_id: batchId,
    };
  });

  const BATCH_SIZE = 200;
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const { error } = await supabase.from("guest_email_queue").insert(rows.slice(i, i + BATCH_SIZE));
    if (error) throw new Error(`Failed to enqueue guest emails: ${error.message}`);
  }

  return { batchId, queued: rows.length };
}

export async function processGuestQueue(limit = 50): Promise<{
  sent: number;
  failed: number;
  remaining: number;
}> {
  await verifyTransporter();

  const staleCutoff = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  await supabase
    .from("guest_email_queue")
    .update({ status: "pending", error: "Recovered from stale sending state" })
    .eq("status", "processing")
    .lt("created_at", staleCutoff);

  const { data: emails, error } = await supabase
    .from("guest_email_queue")
    .select("*")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error) throw new Error(`Guest queue fetch error: ${error.message}`);
  if (!emails || emails.length === 0) return { sent: 0, failed: 0, remaining: 0 };

  const ids = emails.map((e) => e.id);
  await supabase
    .from("guest_email_queue")
    .update({ status: "processing" })
    .in("id", ids);

  let sent = 0;
  let failed = 0;
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://speui.org";

  // Resolve guest email sender display name from guest_branding (defaults to "SEMS")
  const { data: guestBranding } = await supabase
    .from("guest_branding")
    .select("email_sender_name")
    .eq("id", "default")
    .maybeSingle();
  const guestFromAddress = formatFromAddress(guestBranding?.email_sender_name || "SEMS");

  await runConcurrent(emails, 3, async (email) => {
    try {
      // 1. Rewrite <a href="..."> links for click tracking
      let trackedHtml = (email.html_body || "").replace(
        /<a\s([^>]*?)href=["']([^"']+)["']([^>]*)>/gi,
        (_match: string, before: string, href: string, after: string) => {
          if (
            href.startsWith("mailto:") ||
            href.includes("/api/unsubscribe") ||
            href.includes("/api/track/")
          ) {
            return `<a ${before}href="${href}"${after}>`;
          }
          const tracked = `${baseUrl}/api/track/click?id=${email.id}&url=${encodeURIComponent(href)}&guest=1`;
          return `<a ${before}href="${tracked}"${after}>`;
        }
      );

      // 2. Append open-tracking pixel
      const pixel = `<img src="${baseUrl}/api/track/open?id=${email.id}&guest=1" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;" />`;
      if (trackedHtml.includes("</body>")) {
        trackedHtml = trackedHtml.replace("</body>", `${pixel}</body>`);
      } else {
        trackedHtml += pixel;
      }

      let lastError: unknown = null;
      for (let attempt = 1; attempt <= MAX_SEND_RETRIES; attempt++) {
        try {
          await sendMailWithFailover({
            from: guestFromAddress,
            to: email.to_email,
            subject: email.subject,
            html: trackedHtml,
            text: email.text_body || undefined,
          });
          lastError = null;
          break;
        } catch (err) {
          lastError = err;
          const transient = isTransientSmtpError(err);
          if (!transient || attempt >= MAX_SEND_RETRIES) break;
          const backoffMs = BASE_RETRY_DELAY_MS * Math.pow(2, attempt - 1);
          await sleep(backoffMs);
        }
      }

      if (lastError) throw lastError;

      await supabase
        .from("guest_email_queue")
        .update({ status: "sent", sent_at: new Date().toISOString(), error: null })
        .eq("id", email.id);

      sent++;
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "Unknown error";
      await supabase
        .from("guest_email_queue")
        .update({ status: "failed", error: errorMsg })
        .eq("id", email.id);

      failed++;
    }
  });

  const { count } = await supabase
    .from("guest_email_queue")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");

  return { sent, failed, remaining: count || 0 };
}

export async function retryFailedGuestEmailsForBatch(batchId: string): Promise<{ retried: number }> {
  const { data, error } = await supabase
    .from("guest_email_queue")
    .update({ status: "pending", error: null })
    .eq("batch_id", batchId)
    .eq("status", "failed")
    .select("id");

  if (error) throw new Error(error.message);
  return { retried: data?.length ?? 0 };
}


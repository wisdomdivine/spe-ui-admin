import { supabase } from "@/lib/supabase";

// In-memory record of revoked user IDs and the timestamp they were revoked
const revokedUsers = new Map<string, { reason: string; timestamp: number }>();

// In-memory cache for user validation to avoid querying Supabase on every single request
interface UserCacheEntry {
  exists: boolean;
  password_hash?: string;
  cachedAt: number;
}
const userValidationCache = new Map<string, UserCacheEntry>();

const CACHE_TTL_MS = 10_000; // 10 seconds

/**
 * Revoke a user's session in real time.
 * 1. Immediately updates in-memory revocation map and purges local validation cache.
 * 2. Broadcasts a high-priority "session_revoked" event over Supabase Realtime to all connected browsers.
 */
export async function revokeSession(
  userId: string,
  reason: "deleted" | "password_changed" | "role_changed" = "deleted"
): Promise<void> {
  const now = Date.now();
  revokedUsers.set(userId, { reason, timestamp: now });
  userValidationCache.delete(userId);

  // Broadcast to all active client tabs via Supabase Realtime channel
  try {
    const channel = supabase.channel("session-invalidation");
    await new Promise<void>((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          supabase.removeChannel(channel);
          resolve();
        }
      }, 2500);

      channel.subscribe(async (status) => {
        if (status === "SUBSCRIBED" && !settled) {
          try {
            await channel.send({
              type: "broadcast",
              event: "session_revoked",
              payload: { userId, reason, timestamp: now },
            });
          } catch (e) {
            console.error("[Session Invalidator] Failed to send broadcast:", e);
          } finally {
            settled = true;
            clearTimeout(timer);
            await supabase.removeChannel(channel);
            resolve();
          }
        }
      });
    });
  } catch (err) {
    console.error("[Session Invalidator] Broadcast error:", err);
  }
}

/**
 * Check if a session has been revoked or invalidated.
 * Returns `true` if the session is INVALID/REVOKED, `false` if still valid.
 */
export async function isSessionRevoked(userId: string, tokenPwh?: string): Promise<boolean> {
  // If explicitly revoked in this server instance
  if (revokedUsers.has(userId)) {
    return true;
  }

  const now = Date.now();
  const cached = userValidationCache.get(userId);
  if (cached && now - cached.cachedAt < CACHE_TTL_MS) {
    if (!cached.exists) return true;
    if (tokenPwh && cached.password_hash && !cached.password_hash.endsWith(tokenPwh)) {
      return true;
    }
    return false;
  }

  // Check database
  try {
    const { data: user, error } = await supabase
      .from("admin_users")
      .select("id, password_hash")
      .eq("id", userId)
      .single();

    if (error || !user) {
      userValidationCache.set(userId, { exists: false, cachedAt: now });
      revokedUsers.set(userId, { reason: "deleted", timestamp: now });
      return true;
    }

    userValidationCache.set(userId, {
      exists: true,
      password_hash: user.password_hash,
      cachedAt: now,
    });

    // If token has a password hash fingerprint and it doesn't match current hash, it was changed
    if (tokenPwh && user.password_hash && !user.password_hash.endsWith(tokenPwh)) {
      revokedUsers.set(userId, { reason: "password_changed", timestamp: now });
      return true;
    }

    return false;
  } catch {
    // If DB check fails due to network, fail open unless already cached
    return false;
  }
}

"use client";

import React, { useEffect, useState, useRef } from "react";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { IconAlertTriangle, IconLock, IconLogin, IconShieldX } from "@tabler/icons-react";
import { getBrowserSupabase } from "@/lib/supabase-browser";

interface InvalidationInfo {
  reason: "deleted" | "password_changed" | "role_changed" | "revoked" | string;
  timestamp: number;
}

export default function SessionWatcher() {
  const pathname = usePathname();
  const [currentUser, setCurrentUser] = useState<{ id: string; email: string; role: string } | null>(null);
  const [invalidation, setInvalidation] = useState<InvalidationInfo | null>(null);
  const [countdown, setCountdown] = useState(4);
  const isHandlingRef = useRef(false);

  const isExcludedPage = pathname === "/login" || pathname === "/login/" || pathname.startsWith("/dev");

  // 1. Check current authenticated user
  useEffect(() => {
    if (isExcludedPage) return;

    let mounted = true;
    fetch("/api/auth/me")
      .then((res) => {
        if (res.ok) return res.json();
        return null;
      })
      .then((data) => {
        if (mounted && data?.user?.id) {
          setCurrentUser(data.user);
        }
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, [pathname, isExcludedPage]);

  // 2. Trigger invalidation flow
  const triggerInvalidation = (reason: string) => {
    if (isHandlingRef.current) return;
    isHandlingRef.current = true;

    setInvalidation({ reason, timestamp: Date.now() });

    // Instantly terminate cookie on server
    fetch("/api/auth/logout", { method: "POST" }).catch(() => {});

    // Countdown and redirect
    let timer = 4;
    setCountdown(timer);
    const interval = setInterval(() => {
      timer -= 1;
      setCountdown(timer);
      if (timer <= 0) {
        clearInterval(interval);
        window.location.href = "/login";
      }
    }, 1000);
  };

  // 3. Connect to Supabase Realtime channel for instant broadcast
  useEffect(() => {
    if (isExcludedPage || !currentUser?.id) return;

    const supabase = getBrowserSupabase();
    if (!supabase) return;

    const channelName = `session-invalidation`;
    const channel = supabase.channel(channelName);

    channel
      .on("broadcast", { event: "session_revoked" }, (response: any) => {
        const payload = response?.payload;
        if (!payload) return;

        const targetId = payload.userId;
        if (targetId === currentUser.id || targetId === "all") {
          console.warn("[Realtime Session Invalidator] Received session revocation:", payload);
          triggerInvalidation(payload.reason || "revoked");
        }
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          // Connected to realtime session invalidator
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUser?.id, isExcludedPage]);

  // 4. Fallback checks: Window focus and periodic heartbeat
  useEffect(() => {
    if (isExcludedPage || !currentUser?.id) return;

    const verifyAlive = async () => {
      if (isHandlingRef.current) return;
      try {
        const res = await fetch("/api/auth/me");
        if (res.status === 401) {
          triggerInvalidation("revoked");
        }
      } catch {}
    };

    const handleFocus = () => {
      verifyAlive();
    };

    window.addEventListener("focus", handleFocus);
    const interval = setInterval(verifyAlive, 25000); // 25s heartbeat

    return () => {
      window.removeEventListener("focus", handleFocus);
      clearInterval(interval);
    };
  }, [currentUser?.id, isExcludedPage]);

  if (!invalidation) return null;

  const isDeleted = invalidation.reason === "deleted";
  const isPasswordChanged = invalidation.reason === "password_changed";

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-gray-950/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95 }}
          transition={{ type: "spring", stiffness: 350, damping: 25 }}
          className="relative bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-[2.5rem] shadow-2xl p-8 sm:p-10 max-w-md w-full text-center overflow-hidden"
        >
          {/* Glowing accent backdrop */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-24 bg-red-500/10 dark:bg-red-500/20 blur-3xl rounded-full pointer-events-none" />

          <div className="relative">
            {/* Icon badge */}
            <div className="mx-auto w-16 h-16 rounded-3xl bg-red-50 dark:bg-red-950/50 border border-red-100 dark:border-red-900/50 text-red-600 dark:text-red-400 flex items-center justify-center mb-6 shadow-sm shadow-red-500/10">
              {isDeleted ? (
                <IconShieldX size={32} strokeWidth={2.2} />
              ) : isPasswordChanged ? (
                <IconLock size={32} strokeWidth={2.2} />
              ) : (
                <IconAlertTriangle size={32} strokeWidth={2.2} />
              )}
            </div>

            {/* Title */}
            <h2 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight mb-2">
              {isDeleted
                ? "Account Removed"
                : isPasswordChanged
                ? "Password Updated"
                : "Session Terminated"}
            </h2>

            {/* Description */}
            <p className="text-sm text-gray-500 dark:text-gray-400 font-medium leading-relaxed mb-6">
              {isDeleted ? (
                <>
                  Your administrator account was deleted from the management portal.
                  Your active session has been immediately revoked.
                </>
              ) : isPasswordChanged ? (
                <>
                  Your account password was changed from the developer portal.
                  For your security, all active sessions have been terminated in real time.
                </>
              ) : (
                <>
                  Your session has been invalidated by the administrative management system.
                  Please sign in again to continue.
                </>
              )}
            </p>

            {/* Redirection indicator */}
            <div className="bg-gray-50 dark:bg-gray-800/60 rounded-2xl p-3.5 mb-6 border border-gray-100 dark:border-gray-800 flex items-center justify-center gap-2 text-xs font-bold text-gray-500 dark:text-gray-400">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              <span>Redirecting to login in {countdown}s...</span>
            </div>

            {/* Immediate Action Button */}
            <button
              onClick={() => {
                window.location.href = "/login";
              }}
              className="w-full bg-red-600 hover:bg-red-700 text-white rounded-2xl py-4 font-black text-xs uppercase tracking-widest shadow-lg shadow-red-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer outline-none"
            >
              <IconLogin size={16} />
              <span>Log In Again</span>
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

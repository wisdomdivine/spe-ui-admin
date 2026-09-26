"use client";

import React, { useState, useEffect, useCallback } from "react";
import { showAlert, showConfirm } from "@/components/CustomDialog";
import { motion, AnimatePresence } from "framer-motion";
import {
  IconMail,
  IconEye,
  IconPointer,
  IconAlertTriangle,
  IconClock,
  IconCircleX,
  IconLoader2,
  IconChartBar,
  IconExternalLink,
  IconChevronDown,
  IconChevronUp,
  IconRefresh,
  IconRotate2,
  IconSend,
  IconTrash,
  IconCheck,
} from "@tabler/icons-react";
import CustomDropdown from "@/components/CustomDropdown";

/* ═══════════════════════════════════════════════════════
   TYPES
   ═══════════════════════════════════════════════════════ */
interface FailedDelivery {
  id: string;
  to_email: string;
  error: string | null;
}

interface Campaign {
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
  failedDeliveries: FailedDelivery[];
}

interface Totals {
  totalSent: number;
  totalFailed: number;
  totalPending: number;
  totalOpens: number;
  totalUniqueOpens: number;
  totalClicks: number;
  totalCampaigns: number;
  avgOpenRate: number;
  avgClickRate: number;
}

interface DailyPoint {
  date: string;
  sent: number;
  opens: number;
  clicks: number;
}

/* ═══════════════════════════════════════════════════════
   COMPONENT
   ═══════════════════════════════════════════════════════ */
export default function EmailAnalyticsPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [daily, setDaily] = useState<DailyPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState("");
  const [days, setDays] = useState(30);
  const [expandedBatch, setExpandedBatch] = useState<string | null>(null);
  const [retryingBatchId, setRetryingBatchId] = useState<string | null>(null);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [deletingBatchId, setDeletingBatchId] = useState<string | null>(null);
  const [selectedBatchIds, setSelectedBatchIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [processingQueue, setProcessingQueue] = useState(false);
  const [processProgress, setProcessProgress] = useState<string | null>(null);

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (source) params.set("source", source);
      params.set("days", String(days));
      const res = await fetch(`/api/email-analytics?${params}`);
      if (res.ok) {
        const data = await res.json();
        setCampaigns(data.campaigns || []);
        setTotals(data.totals || null);
        setDaily(data.daily || []);
      }
    } catch {
      // silent
    }
    setLoading(false);
  }, [source, days]);

  const retryFailedForBatch = useCallback(async (batchId: string) => {
    setRetryingBatchId(batchId);
    try {
      const res = await fetch("/api/email-queue/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batch_id: batchId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        await showAlert(typeof data.error === "string" ? data.error : "Retry failed");
        return;
      }
      if (data.retried === 0 && data.message) {
        await showAlert(data.message);
        return;
      }
      await fetchAnalytics();
    } finally {
      setRetryingBatchId(null);
    }
  }, [fetchAnalytics]);

  const processPendingQueue = useCallback(async () => {
    if (processingQueue) return;
    setProcessingQueue(true);
    setProcessProgress("Starting queue delivery...");
    try {
      let done = false;
      let totalProcessed = 0;
      while (!done) {
        const res = await fetch("/api/email-queue/process?limit=30", { method: "POST" });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error || "Queue processing error");
        }
        const data = await res.json();
        totalProcessed += (data.sent || 0) + (data.failed || 0);
        setProcessProgress(`Delivered ${totalProcessed} emails (${data.remaining ?? 0} remaining)...`);
        if ((data.sent === 0 && data.failed === 0) || (data.remaining ?? 0) <= 0) {
          done = true;
        }
      }
      setProcessProgress(null);
      await fetchAnalytics();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error processing queue";
      await showAlert(msg);
      setProcessProgress(null);
    } finally {
      setProcessingQueue(false);
    }
  }, [processingQueue, fetchAnalytics]);

  const handleResetAll = async () => {
    setResetting(true);
    try {
      const res = await fetch("/api/email-analytics", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        await showAlert(typeof d.error === "string" ? d.error : "Failed to reset stats");
        return;
      }
      setShowResetModal(false);
      setSelectedBatchIds(new Set());
      await fetchAnalytics();
    } catch {
      await showAlert("Network error");
    } finally {
      setResetting(false);
    }
  };

  const handleDeleteBatch = async (batchId: string, subject: string) => {
    if (
      !(await showConfirm(
        `Delete campaign "${subject}"?\n\nThis will remove this campaign and all its delivery, open, and click stats.`
      ))
    ) {
      return;
    }
    setDeletingBatchId(batchId);
    try {
      const res = await fetch("/api/email-analytics", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batch_id: batchId }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        await showAlert(typeof d.error === "string" ? d.error : "Failed to delete campaign");
        return;
      }
      setSelectedBatchIds((prev) => {
        const next = new Set(prev);
        next.delete(batchId);
        return next;
      });
      if (expandedBatch === batchId) {
        setExpandedBatch(null);
      }
      await fetchAnalytics();
    } catch {
      await showAlert("Network error");
    } finally {
      setDeletingBatchId(null);
    }
  };

  const toggleSelect = (batchId: string) => {
    setSelectedBatchIds((prev) => {
      const next = new Set(prev);
      if (next.has(batchId)) next.delete(batchId);
      else next.add(batchId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedBatchIds.size === campaigns.length) {
      setSelectedBatchIds(new Set());
    } else {
      setSelectedBatchIds(new Set(campaigns.map((c) => c.batch_id)));
    }
  };

  const handleBulkDelete = async () => {
    if (selectedBatchIds.size === 0) return;
    if (
      !(await showConfirm(
        `Delete ${selectedBatchIds.size} campaign${selectedBatchIds.size > 1 ? "s" : ""}? All delivery, open, and click stats will be removed.`
      ))
    ) {
      return;
    }
    setBulkDeleting(true);
    try {
      const res = await fetch("/api/email-analytics", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batch_ids: Array.from(selectedBatchIds) }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        await showAlert(typeof d.error === "string" ? d.error : "Failed to delete campaigns");
        return;
      }
      setSelectedBatchIds(new Set());
      await fetchAnalytics();
    } catch {
      await showAlert("Network error");
    } finally {
      setBulkDeleting(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const fmt = (n: number) => n.toLocaleString();

  return (
    <div className="p-4 sm:p-6 lg:p-12">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-7xl mx-auto space-y-8"
      >
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <h2 className="text-3xl sm:text-4xl font-black text-gray-900 dark:text-white tracking-tight">Email Analytics</h2>
            </div>
            <p className="text-gray-500 font-medium text-sm sm:text-base">
              Track open rates, click rates, and delivery metrics across campaigns.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full md:w-auto">
            {/* Source filter */}
            <CustomDropdown
              value={source}
              onChange={(val) => setSource(val)}
              options={[
                { value: "", label: "All Sources" },
                { value: "newsletter", label: "Newsletter" },
                { value: "voters", label: "Voters" },
              ]}
              className="flex-1 sm:flex-none sm:w-40 min-w-[130px]"
            />

            {/* Days filter */}
            <CustomDropdown
              value={days}
              onChange={(val) => setDays(Number(val))}
              options={[
                { value: 7, label: "Last 7 days" },
                { value: 30, label: "Last 30 days" },
                { value: 90, label: "Last 90 days" },
                { value: 365, label: "Last 365 days" },
              ]}
              className="flex-1 sm:flex-none sm:w-44 min-w-[140px]"
            />

            <button
              onClick={fetchAnalytics}
              disabled={loading}
              className="w-full sm:w-auto justify-center flex items-center gap-2 bg-blue-50 text-blue-600 dark:bg-blue-950/30 dark:text-blue-400 px-5 py-3 rounded-xl sm:rounded-2xl font-bold text-sm hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors cursor-pointer"
            >
              <IconRefresh size={16} className={loading ? "animate-spin" : ""} />
              Refresh
            </button>

            <button
              onClick={() => setShowResetModal(true)}
              disabled={loading || resetting || (!totals?.totalCampaigns && campaigns.length === 0)}
              className="w-full sm:w-auto justify-center flex items-center gap-2 bg-red-50 text-red-600 dark:bg-red-950/30 dark:text-red-400 px-5 py-3 rounded-xl sm:rounded-2xl font-bold text-sm hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              title="Reset all stats back to zero"
            >
              <IconRotate2 size={16} />
              Reset Stats
            </button>
          </div>
        </header>

        {/* Reset Confirmation Modal */}
        <AnimatePresence>
          {showResetModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="bg-white dark:bg-[#121226] border border-gray-100 dark:border-gray-800 rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-6"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-red-100 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                    <IconAlertTriangle size={24} />
                  </div>
                  <div>
                    <h3 className="text-xl font-black text-gray-900 dark:text-white tracking-tight">
                      Reset All Email Stats?
                    </h3>
                    <p className="text-xs text-gray-400 font-medium">
                      Set all analytics back to zero
                    </p>
                  </div>
                </div>

                <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                  This will permanently delete all email campaign logs, delivery history, opens, and click tracking data. All metrics and graphs will be reset back to zero. This action cannot be undone.
                </p>

                <div className="flex flex-col-reverse sm:flex-row items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowResetModal(false)}
                    disabled={resetting}
                    className="w-full sm:w-1/2 py-3 px-4 rounded-xl font-bold text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleResetAll}
                    disabled={resetting}
                    className="w-full sm:w-1/2 py-3 px-4 rounded-xl font-bold text-sm bg-red-600 hover:bg-red-700 text-white flex items-center justify-center gap-2 shadow-lg shadow-red-500/20 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {resetting ? (
                      <>
                        <IconLoader2 size={16} className="animate-spin" />
                        Resetting...
                      </>
                    ) : (
                      <>
                        <IconRotate2 size={16} />
                        Reset to Zero
                      </>
                    )}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {loading && !totals ? (
          <div className="flex justify-center py-32">
            <IconLoader2 className="animate-spin text-blue-600" size={36} />
          </div>
        ) : (
          <>
            {/* Delivery in progress banner */}
            {totals && totals.totalPending > 0 && (
              <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/40 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-6">
                <div>
                  <p className="text-sm font-black text-blue-900 dark:text-blue-200 flex items-center gap-2">
                    <IconClock size={16} className="text-blue-600 dark:text-blue-400" /> Delivery In Progress ({totals.totalPending} pending)
                  </p>
                  <p className="text-xs text-blue-700 dark:text-blue-300 mt-1">
                    {processProgress || "Some emails from your campaign are waiting in queue. Click below to continue delivering them."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={processPendingQueue}
                  disabled={processingQueue}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs uppercase tracking-wider shrink-0 disabled:opacity-60 transition-colors"
                >
                  {processingQueue ? (
                    <>
                      <IconLoader2 size={16} className="animate-spin" />
                      Delivering...
                    </>
                  ) : (
                    <>
                      <IconSend size={16} />
                      Send Remaining ({totals.totalPending})
                    </>
                  )}
                </button>
              </div>
            )}

            {/* KPI Cards */}
            {totals && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
                <KpiCard
                  icon={IconSend}
                  label="Sent"
                  value={fmt(totals.totalSent)}
                  color="blue"
                />
                <KpiCard
                  icon={IconEye}
                  label="Opens"
                  value={fmt(totals.totalUniqueOpens)}
                  sub={`${(totals.avgOpenRate * 100).toFixed(1)}% avg rate`}
                  color="emerald"
                />
                <KpiCard
                  icon={IconPointer}
                  label="Clicks"
                  value={fmt(totals.totalClicks)}
                  sub={`${(totals.avgClickRate * 100).toFixed(1)}% avg rate`}
                  color="violet"
                />
                <KpiCard
                  icon={IconAlertTriangle}
                  label="Failed"
                  value={fmt(totals.totalFailed)}
                  color="red"
                />
                <KpiCard
                  icon={IconChartBar}
                  label="Campaigns"
                  value={fmt(totals.totalCampaigns)}
                  color="amber"
                />
              </div>
            )}

            {/* Daily Activity */}
            {daily.length > 0 && (
              <div className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent p-4 sm:p-8">
                <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-widest mb-6">
                  Daily Activity
                </h3>
                <MiniChart data={daily} />
              </div>
            )}

            {/* Campaign List */}
            <div className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent overflow-hidden">
              <div className="p-4 sm:p-6 pb-4 border-b border-gray-50 dark:border-transparent flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  {campaigns.length > 0 && (
                    <button
                      type="button"
                      onClick={toggleSelectAll}
                      className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-all cursor-pointer ${
                        selectedBatchIds.size === campaigns.length && campaigns.length > 0
                          ? "bg-blue-600 border-blue-600"
                          : "border-gray-300 dark:border-gray-600 hover:border-blue-400"
                      }`}
                      title="Select all campaigns"
                    >
                      {selectedBatchIds.size === campaigns.length && campaigns.length > 0 && (
                        <IconCheck size={12} className="text-white stroke-[3]" />
                      )}
                    </button>
                  )}
                  <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-widest flex items-center gap-2">
                    <IconMail size={14} className="text-blue-500" /> Campaigns
                  </h3>
                </div>

                {selectedBatchIds.size > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-gray-500">
                      {selectedBatchIds.size} selected
                    </span>
                    <button
                      type="button"
                      onClick={handleBulkDelete}
                      disabled={bulkDeleting}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 text-red-700 text-xs font-bold hover:bg-red-100 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {bulkDeleting ? (
                        <IconLoader2 size={13} className="animate-spin" />
                      ) : (
                        <IconTrash size={13} />
                      )}
                      Delete selected
                    </button>
                  </div>
                )}
              </div>

              {campaigns.length === 0 ? (
                <div className="text-center py-20">
                  <IconMail size={48} className="mx-auto text-gray-200 dark:text-gray-800 mb-4" />
                  <p className="text-gray-400 font-bold">No campaigns found</p>
                  <p className="text-gray-300 dark:text-gray-700 text-sm mt-1">
                    Send your first email campaign to see analytics here.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-gray-50 dark:divide-transparent">
                  {campaigns.map((c) => (
                    <CampaignRow
                      key={c.batch_id}
                      campaign={c}
                      selected={selectedBatchIds.has(c.batch_id)}
                      onToggleSelect={() => toggleSelect(c.batch_id)}
                      expanded={expandedBatch === c.batch_id}
                      onToggle={() =>
                        setExpandedBatch(expandedBatch === c.batch_id ? null : c.batch_id)
                      }
                      retrying={retryingBatchId === c.batch_id}
                      onRetryFailed={() => retryFailedForBatch(c.batch_id)}
                      onSendPending={processPendingQueue}
                      processing={processingQueue}
                      onDelete={() => handleDeleteBatch(c.batch_id, c.subject)}
                      deleting={deletingBatchId === c.batch_id}
                    />
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </motion.div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   KPI CARD
   ═══════════════════════════════════════════════════════ */
function KpiCard({
  icon: Icon,
  label,
  value,
  sub,
  color,
}: {
  icon: any;
  label: string;
  value: string;
  sub?: string;
  color: "blue" | "emerald" | "violet" | "red" | "amber";
}) {
  const colorMap = {
    blue: "bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400",
    emerald: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400",
    violet: "bg-violet-50 text-violet-600 dark:bg-violet-950/40 dark:text-violet-400",
    red: "bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400",
    amber: "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400",
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-white dark:bg-[#131326] rounded-2xl border border-gray-100 dark:border-transparent shadow-sm p-4 sm:p-6"
    >
      <div className="flex items-center gap-3 mb-2 sm:mb-3">
        <div className={`w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl flex items-center justify-center ${colorMap[color]}`}>
          <Icon size={16} />
        </div>
      </div>
      <p className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white tracking-tight">{value}</p>
      <p className="text-[10px] sm:text-xs font-bold text-gray-400 uppercase tracking-widest mt-1">{label}</p>
      {sub && <p className="text-[10px] sm:text-xs text-gray-400 mt-1">{sub}</p>}
    </motion.div>
  );
}

/* ═══════════════════════════════════════════════════════
   CAMPAIGN ROW
   ═══════════════════════════════════════════════════════ */
function CampaignRow({
  campaign: c,
  expanded,
  onToggle,
  retrying,
  onRetryFailed,
  onSendPending,
  processing,
  onDelete,
  deleting,
  selected,
  onToggleSelect,
}: {
  campaign: Campaign;
  expanded: boolean;
  onToggle: () => void;
  retrying: boolean;
  onRetryFailed: () => void;
  onSendPending?: () => void;
  processing?: boolean;
  onDelete?: () => void;
  deleting?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
}) {
  const openRate = c.sent > 0 ? ((c.uniqueOpens / c.sent) * 100).toFixed(1) : "0";
  const clickRate = c.sent > 0 ? ((c.clicks / c.sent) * 100).toFixed(1) : "0";
  const failures = c.failedDeliveries ?? [];

  return (
    <div>
      <div className={`flex flex-col sm:flex-row items-stretch transition-colors ${selected ? "bg-blue-50/30 dark:bg-blue-950/20" : "hover:bg-gray-50 dark:hover:bg-gray-900/30"}`}>
        <div className="flex items-center pl-4 sm:pl-6 py-4 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect?.();
            }}
            className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-all cursor-pointer ${
              selected
                ? "bg-blue-600 border-blue-600"
                : "border-gray-300 dark:border-gray-600 hover:border-blue-400"
            }`}
            title="Select campaign"
          >
            {selected && <IconCheck size={12} className="text-white stroke-[3]" />}
          </button>
        </div>
        <button
          type="button"
          onClick={onToggle}
          className="flex-1 min-w-0 text-left px-3 sm:px-4 py-4 sm:py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
        >
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-3 mb-1.5">
              <h4 className="font-bold text-gray-900 dark:text-white truncate">{c.subject}</h4>
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0 bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400">
                {c.source}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-400">
              <span className="flex items-center gap-1">
                <IconClock size={11} />
                {new Date(c.created_at).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
              <span className="flex items-center gap-1">
                <IconSend size={11} />
                {c.sent}/{c.total} delivered
              </span>
              {c.failed > 0 && (
                <span className="flex items-center gap-1 text-red-500 font-bold">
                  <IconCircleX size={11} />
                  {c.failed} failed
                </span>
              )}
              {c.pending > 0 && (
                <span className="flex items-center gap-1 text-amber-400">
                  <IconLoader2 size={11} />
                  {c.pending} pending
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-4 sm:gap-6 text-center self-start sm:self-auto shrink-0">
            <div>
              <p className="text-base sm:text-lg font-black text-gray-900 dark:text-white">{openRate}%</p>
              <p className="text-[9px] sm:text-[10px] font-bold text-gray-400 uppercase">Opens</p>
            </div>
            <div>
              <p className="text-base sm:text-lg font-black text-gray-900 dark:text-white">{clickRate}%</p>
              <p className="text-[9px] sm:text-[10px] font-bold text-gray-400 uppercase">Clicks</p>
            </div>
          </div>
        </button>

        <div className="flex items-center justify-between sm:justify-center gap-2 px-4 sm:px-0 sm:pr-6 py-2 sm:py-4 shrink-0 sm:border-l sm:border-transparent border-t sm:border-t-0 border-gray-50 dark:border-transparent">
          {c.pending > 0 && onSendPending && (
            <button
              type="button"
              onClick={onSendPending}
              disabled={processing}
              className="flex items-center gap-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 px-3 py-1.5 sm:py-2 text-xs font-black uppercase tracking-wide hover:bg-blue-100 disabled:opacity-60 transition-colors"
            >
              {processing ? <IconLoader2 size={14} className="animate-spin" /> : <IconSend size={14} />}
              Send Remaining ({c.pending})
            </button>
          )}
          {c.failed > 0 && (
            <button
              type="button"
              onClick={onRetryFailed}
              disabled={retrying}
              className="flex items-center gap-1.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 px-3 py-1.5 sm:py-2 text-xs font-black uppercase tracking-wide hover:bg-red-100 disabled:opacity-60 transition-colors"
            >
              {retrying ? <IconLoader2 size={14} className="animate-spin" /> : <IconRotate2 size={14} />}
              Retry failed
            </button>
          )}

          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              disabled={deleting}
              title="Delete campaign"
              className="text-gray-400 hover:text-red-600 dark:hover:text-red-400 p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer disabled:opacity-50"
            >
              {deleting ? (
                <IconLoader2 size={16} className="animate-spin text-red-500" />
              ) : (
                <IconTrash size={16} />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onToggle}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-1.5 rounded-lg"
            aria-expanded={expanded}
          >
            {expanded ? <IconChevronUp size={18} /> : <IconChevronDown size={18} />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="px-6 pb-6 pt-2 border-t border-gray-50 dark:border-transparent">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                <MiniStat icon={IconSend} label="Delivered" value={String(c.sent)} color="text-blue-500" />
                <MiniStat icon={IconEye} label="Unique Opens" value={String(c.uniqueOpens)} color="text-emerald-500" />
                <MiniStat icon={IconEye} label="Total Opens" value={String(c.opens)} color="text-emerald-400" />
                <MiniStat icon={IconPointer} label="Total Clicks" value={String(c.clicks)} color="text-violet-500" />
              </div>

              {failures.length > 0 && (
                <div className="mb-6">
                  <h5 className="text-[10px] font-black text-red-600 dark:text-red-400 uppercase tracking-widest mb-3 flex items-center gap-2">
                    <IconAlertTriangle size={12} />
                    Delivery failures
                  </h5>
                  <div className="space-y-2">
                    {failures.map((f) => (
                      <div
                        key={f.id}
                        className="rounded-xl border border-red-100 dark:border-red-900/30 bg-red-50/50 dark:bg-red-950/20 px-4 py-3 text-sm"
                      >
                        <p className="font-bold text-gray-900 dark:text-white break-all">{f.to_email}</p>
                        <p className="text-xs text-red-800/90 dark:text-red-300 mt-1 font-mono leading-relaxed whitespace-pre-wrap">
                          {f.error || "No error message stored"}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Top Links */}
              {c.topLinks.length > 0 && (
                <div>
                  <h5 className="text-[10px] font-black text-gray-400 dark:text-gray-300 uppercase tracking-widest mb-3">
                    Top Clicked Links
                  </h5>
                  <div className="space-y-2">
                    {c.topLinks.map((link, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between bg-gray-50 dark:bg-[#1a1a32] rounded-xl px-4 py-2.5"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <IconExternalLink size={12} className="text-gray-400 dark:text-blue-400 shrink-0" />
                          <span className="text-sm text-gray-600 dark:text-blue-400 font-medium truncate">{link.url}</span>
                        </div>
                        <span className="text-sm font-bold text-gray-900 dark:text-white ml-4">{link.count}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   MINI STAT
   ═══════════════════════════════════════════════════════ */
function MiniStat({
  icon: Icon,
  label,
  value,
  color,
}: {
  icon: any;
  label: string;
  value: string;
  color: string;
}) {
  return (
    <div className="bg-gray-50 dark:bg-[#1a1a32] rounded-xl p-4">
      <div className="flex items-center gap-2 mb-1">
        <Icon size={14} className={color} />
        <span className="text-[10px] font-bold text-gray-400 dark:text-gray-300 uppercase tracking-wider">{label}</span>
      </div>
      <p className="text-xl font-black text-gray-900 dark:text-white">{value}</p>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   MINI CHART
   ═══════════════════════════════════════════════════════ */
function MiniChart({ data }: { data: DailyPoint[] }) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const maxVal = Math.max(...data.map((d) => Math.max(d.sent, d.opens, d.clicks)), 1);
  const activeItem = hoveredIndex !== null ? data[hoveredIndex] : data[data.length - 1];

  return (
    <div className="space-y-6">
      {/* Legend & Active Readout */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-6 text-xs font-bold text-gray-400">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-blue-500" /> Sent
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400" /> Opens
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-purple-500 dark:bg-purple-400" /> Clicks
          </span>
        </div>

        {activeItem && (
          <div className="text-xs font-medium text-gray-500 dark:text-gray-400">
            <span className="font-bold text-gray-900 dark:text-white">
              {new Date(activeItem.date + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}
            </span>
            : {activeItem.sent} sent · {activeItem.opens} opens · {activeItem.clicks} clicks
          </div>
        )}
      </div>

      {/* Bars row */}
      <div className="overflow-x-auto pb-1">
        <div className="flex items-end justify-start gap-4 sm:gap-8 h-40 pt-4 pb-1 min-w-full">
          {data.map((d, i) => {
            const isHovered = hoveredIndex === i;
            const sentH = maxVal > 0 ? (d.sent / maxVal) * 100 : 0;
            const openH = maxVal > 0 ? (d.opens / maxVal) * 100 : 0;
            const clickH = maxVal > 0 ? (d.clicks / maxVal) * 100 : 0;

            const dateLabel = new Date(d.date + "T00:00:00").toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            });

            return (
              <div
                key={d.date || i}
                onMouseEnter={() => setHoveredIndex(i)}
                onMouseLeave={() => setHoveredIndex(null)}
                className="flex flex-col items-center justify-end h-full gap-2 cursor-pointer group shrink-0 min-w-[56px]"
              >
                {/* Bars group without any bounding box or border */}
                <div className="flex items-end justify-center gap-1.5 h-full px-1">
                  <div className="w-2 sm:w-2.5 flex flex-col justify-end h-full">
                    <motion.div
                      initial={{ height: "0%" }}
                      animate={{ height: d.sent > 0 ? `${Math.max(sentH, 6)}%` : "2px" }}
                      transition={{ duration: 0.3, ease: "easeOut" }}
                      className={`w-full rounded-t-sm transition-opacity ${
                        d.sent > 0
                          ? isHovered ? "bg-blue-500 opacity-100" : "bg-blue-600 dark:bg-blue-500 opacity-90"
                          : "bg-gray-100 dark:bg-gray-800"
                      }`}
                    />
                  </div>

                  <div className="w-2 sm:w-2.5 flex flex-col justify-end h-full">
                    <motion.div
                      initial={{ height: "0%" }}
                      animate={{ height: d.opens > 0 ? `${Math.max(openH, 6)}%` : "2px" }}
                      transition={{ duration: 0.3, ease: "easeOut" }}
                      className={`w-full rounded-t-sm transition-opacity ${
                        d.opens > 0
                          ? isHovered ? "bg-emerald-400 opacity-100" : "bg-emerald-500 dark:bg-emerald-400 opacity-90"
                          : "bg-gray-100 dark:bg-gray-800"
                      }`}
                    />
                  </div>

                  <div className="w-2 sm:w-2.5 flex flex-col justify-end h-full">
                    <motion.div
                      initial={{ height: "0%" }}
                      animate={{ height: d.clicks > 0 ? `${Math.max(clickH, 6)}%` : "2px" }}
                      transition={{ duration: 0.3, ease: "easeOut" }}
                      className={`w-full rounded-t-sm transition-opacity ${
                        d.clicks > 0
                          ? isHovered ? "bg-purple-400 opacity-100" : "bg-purple-500 dark:bg-purple-400 opacity-90"
                          : "bg-gray-100 dark:bg-gray-800"
                      }`}
                    />
                  </div>
                </div>

                {/* Date Label */}
                <span
                  className={`text-[11px] font-bold transition-colors ${
                    isHovered
                      ? "text-gray-900 dark:text-white"
                      : "text-gray-400 dark:text-gray-500"
                  }`}
                >
                  {dateLabel}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}


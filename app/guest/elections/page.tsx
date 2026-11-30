"use client";

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { showAlert, showConfirm } from "@/components/CustomDialog";
import {
  IconLoader2,
  IconPlus,
  IconTrash,
  IconChecklist,
  IconUsers,
  IconCrown,
  IconChevronRight,
  IconChevronDown,
  IconChevronUp,
  IconCheck,
  IconArrowLeft,
  IconUserPlus,
  IconSearch,
  IconX,
  IconAlertCircle,
  IconCircleCheck,
  IconBriefcase,
  IconCalendar,
  IconClock,
  IconStopwatch,
  IconPencil,
  IconChartBar,
  IconTrophy,
  IconTrendingUp,
  IconMinus,
  IconRefresh,
  IconToggleLeft,
  IconToggleRight,
  IconPhoto,
  IconUpload,
  IconDownload,
  IconLock,
  IconMail,
  IconHash,
  IconConfetti,
  IconSparkles,
  IconEye,
  IconEyeOff,
  IconCopy,
  IconExternalLink,
  IconLink,
  IconSend,
} from "@tabler/icons-react";
import VoterPicker from "@/components/VoterPicker";
import EligibilitySelector from "@/components/EligibilitySelector";
import EmailCampaignEditor, { Recipient } from "@/components/EmailCampaignEditor";
import VotingLinkEmailModal from "@/components/VotingLinkEmailModal";
import VotedStatusCell from "@/components/VotedStatusCell";
import {
  type VotedSortMode,
  NEXT_VOTED_SORT_MODE,
  VOTED_SORT_LABELS,
  matchesVoterRollSearch,
  sortVotersRoll,
} from "@/lib/voter-roll-display";
import CustomDropdown from "@/components/CustomDropdown";
import MediaPickerModal from "@/components/cms/MediaPickerModal";
import GlitterConfetti from "@/components/GlitterConfetti";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { computeElectionTimeTag } from "@/lib/election-status";
import { motion, AnimatePresence } from "framer-motion";

/* ── Types ── */
interface Election {
  id: string;
  title: string;
  description: string | null;
  status: "Draft" | "Active" | "Completed";
  is_open: boolean;
  show_live_voter_names: boolean;
  voter_auth_type?: "matric" | "email";
  election_type?: "executive" | "legislative" | "both";
  require_accreditation?: boolean;
  send_vote_receipt?: boolean;
  election_date: string | null;
  start_time: string | null;
  end_time: string | null;
  created_at: string;
  /** True when an access password is configured (never receives the hash). */
  has_access_password?: boolean;
  hide_live_results_from_admin?: boolean;
  positions_count: number;
  candidates_count: number;
  voters_count: number;
  is_hidden?: boolean;
}

interface Position {
  id: string;
  election_id: string;
  title: string;
  description: string | null;
  sort_order: number;
  position_type?: "executive" | "legislative";
  allow_multiple?: boolean;
  min_selections?: number;
  max_selections?: number;
  eligible_levels?: string[];
  eligible_departments?: string[];
  eligible_constituencies?: string[];
}

interface Candidate {
  id: string;
  election_id: string;
  position_id: string;
  name: string;
  matric_number: string | null;
  image_url: string | null;
  manifesto: string | null;
  bio?: string | null;
}

interface MediaFile {
  id: string;
  name: string;
  url: string;
}

interface CandidateDraft {
  id: string;
  name: string;
  image_url: string;
  bio: string;
}

interface Voter {
  assignment_id: string;
  election_id: string;
  voter_id: string;
  name: string;
  matric_number: string;
  email: string;
  level: string | null;
  department: string | null;
  constituency?: string | null;
  has_voted: boolean;
  voted_at?: string | null;
  vote_serial?: number | null;
  is_accredited?: boolean;
  accredited_at?: string | null;
  accreditation_token?: string | null;
  assigned_at: string;
}

interface ElectionDetail extends Election {
  positions: Position[];
  candidates: Candidate[];
  voters: Voter[];
  /** Min ballot count from election_votes per position; aligns with Results when roll flags lag. */
  ballots_counted?: number;
}

const TIME_TAG_COLORS: Record<string, string> = {
  Live: "bg-emerald-50 text-emerald-700",
  Upcoming: "bg-amber-50 text-amber-700",
};

const CONTROL_STATUS_COLORS: Record<string, string> = {
  Active: "bg-green-50 text-green-700",
  Completed: "bg-blue-50 text-blue-700",
};

/* ── Helpers ── */
function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function nowTimeStr() {
  return new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function formatTime12(time24: string) {
  const [h, m] = time24.split(":");
  const hour = parseInt(h, 10);
  const ampm = hour >= 12 ? "PM" : "AM";
  const h12 = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
  return `${h12}:${m} ${ampm}`;
}

/** DB times like "10:00:00" → "10am"; "15:00:00" → "3pm" (lowercase; minutes only if non-zero). */
function formatTime12CompactLower(time24: string | null | undefined): string | null {
  if (time24 == null || !String(time24).trim()) return null;
  const parts = String(time24).trim().split(":");
  const hour = parseInt(parts[0], 10);
  const minute = parseInt(parts[1] ?? "0", 10);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return String(time24);
  const h24 = ((hour % 24) + 24) % 24;
  const period = h24 >= 12 ? "pm" : "am";
  const h12 = h24 === 0 ? 12 : h24 > 12 ? h24 - 12 : h24;
  if (minute === 0) return `${h12}${period}`;
  return `${h12}:${String(minute).padStart(2, "0")}${period}`;
}

function formatVotingPeriodPdf(start: string | null | undefined, end: string | null | undefined): string {
  const a = formatTime12CompactLower(start);
  const b = formatTime12CompactLower(end);
  if (!a && !b) return "N/A";
  return `${a ?? "N/A"} to ${b ?? "N/A"}`;
}

function formatDateNice(dateStr: string) {
  return new Date(dateStr + "T00:00:00").toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Computes a live display status based on date+time */
function computeTimeTag(election: { status: string; election_date: string | null; start_time: string | null; end_time: string | null }) {
  return computeElectionTimeTag(election);
}

/** Client-side validation for date/time */
function validateSchedule(date: string, startTime: string, endTime: string, isEditingExisting = false): string | null {
  if (!date || !startTime || !endTime) return "All schedule fields are required.";
  const today = todayStr();
  if (!isEditingExisting && date < today) return "Election date cannot be in the past.";
  if (startTime === endTime) return "Start and end time cannot be the same.";
  if (endTime <= startTime) return "End time must be after start time.";
  if (date === today && !isEditingExisting) {
    const now = nowTimeStr();
    if (startTime < now) return "Start time has already passed. Pick a future time or a later date.";
  }
  return null;
}


const SPE_ELECTION_UNLOCK_PREFIX = "spe_election_unlock:";

function getElectionUnlockToken(electionId: string): string | null {
  if (typeof window === "undefined") return null;
  return sessionStorage.getItem(SPE_ELECTION_UNLOCK_PREFIX + electionId);
}

function setElectionUnlockToken(electionId: string, token: string) {
  sessionStorage.setItem(SPE_ELECTION_UNLOCK_PREFIX + electionId, token);
}

function clearElectionUnlockToken(electionId: string) {
  sessionStorage.removeItem(SPE_ELECTION_UNLOCK_PREFIX + electionId);
}

/** Use on election-scoped API calls when the election may be password-gated. */
function electionAuthHeaders(electionId: string): Record<string, string> {
  const t = getElectionUnlockToken(electionId);
  return t ? { Authorization: `Bearer ${t}` } : {};
}

export default function GuestElectionsPage() {
  const [elections, setElections] = useState<Election[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ElectionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Create dialog
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newDate, setNewDate] = useState("");
  const [newStartTime, setNewStartTime] = useState("");
  const [newEndTime, setNewEndTime] = useState("");
  const [createError, setCreateError] = useState("");
  const [creating, setCreating] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [newAccessPassword, setNewAccessPassword] = useState("");
  const [newAccessPasswordConfirm, setNewAccessPasswordConfirm] = useState("");
  const [newHideResults, setNewHideResults] = useState(false);
  const [newRequireAccreditation, setNewRequireAccreditation] = useState(false);
  const [newSendVoteReceipt, setNewSendVoteReceipt] = useState(false);
  const [newVoterAuthType, setNewVoterAuthType] = useState<"matric" | "email">("matric");
  const [newElectionType, setNewElectionType] = useState<"executive" | "legislative" | "both">("executive");
  const [passwordGateElectionId, setPasswordGateElectionId] = useState<string | null>(null);
  const [gatePassword, setGatePassword] = useState("");
  const [gateError, setGateError] = useState("");
  const [gateLoading, setGateLoading] = useState(false);

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState<Election | ElectionDetail | null>(null);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deletingElection, setDeletingElection] = useState(false);

  const [hideCompletedElections, setHideCompletedElections] = useState(false);
  const [togglingHideCompleted, setTogglingHideCompleted] = useState(false);

  useEffect(() => {
    fetchElections();
    fetchProfileSettings();
  }, []);

  const fetchProfileSettings = async () => {
    try {
      const res = await fetch("/api/guest/profile");
      if (res.ok) {
        const d = await res.json();
        setHideCompletedElections(Boolean(d.hide_completed_elections));
      }
    } catch {}
  };

  const handleToggleHideCompleted = async () => {
    setTogglingHideCompleted(true);
    const nextVal = !hideCompletedElections;
    setHideCompletedElections(nextVal);
    try {
      const res = await fetch("/api/guest/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hide_completed_elections: nextVal }),
      });
      if (!res.ok) setHideCompletedElections(!nextVal);
    } catch {
      setHideCompletedElections(!nextVal);
    } finally {
      setTogglingHideCompleted(false);
    }
  };

  const fetchElections = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/guest/elections");
      if (res.ok) setElections(await res.json());
    } catch {}
    setLoading(false);
  };

  const handleCreate = async () => {
    if (!newTitle.trim()) return;
    setCreateError("");

    // Validate schedule if any field is filled
    if (newDate || newStartTime || newEndTime) {
      const err = validateSchedule(newDate, newStartTime, newEndTime);
      if (err) { setCreateError(err); return; }
    }

    if (newAccessPassword || newAccessPasswordConfirm) {
      if (newAccessPassword.length < 6) {
        setCreateError("Access password must be at least 6 characters.");
        return;
      }
      if (newAccessPassword !== newAccessPasswordConfirm) {
        setCreateError("Access password and confirmation do not match.");
        return;
      }
    }

    const accessPasswordPlain = newAccessPassword.trim();
    setCreating(true);
    try {
      const res = await fetch("/api/guest/elections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle.trim(),
          description: newDesc.trim() || null,
          election_date: newDate || null,
          start_time: newStartTime || null,
          end_time: newEndTime || null,
          access_password: accessPasswordPlain || undefined,
          hide_live_results_from_admin: newHideResults,
          voter_auth_type: newVoterAuthType,
          election_type: newElectionType,
          require_accreditation: newRequireAccreditation,
          send_vote_receipt: newSendVoteReceipt,
        }),
      });
      if (res.ok) {
        const created = await res.json();
        if (accessPasswordPlain && created?.id) {
          try {
            const unlockRes = await fetch(`/api/guest/elections/${created.id}/unlock`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ password: accessPasswordPlain }),
            });
            if (unlockRes.ok) {
              const unlockData = await unlockRes.json();
              if (unlockData.token) setElectionUnlockToken(created.id, unlockData.token);
            }
          } catch {
            // List still works; user can unlock manually
          }
        }
        setNewTitle("");
        setNewDesc("");
        setNewDate("");
        setNewStartTime("");
        setNewEndTime("");
        setNewAccessPassword("");
        setNewAccessPasswordConfirm("");
        setNewHideResults(false);
        setNewRequireAccreditation(false);
        setNewSendVoteReceipt(false);
        setNewVoterAuthType("matric");
        setNewElectionType("executive");
        setCreateError("");
        setShowCreate(false);
        fetchElections();
      } else {
        const d = await res.json();
        setCreateError(d.error || "Failed to create");
      }
    } catch {}
    setCreating(false);
  };

  const promptDelete = (election: Election | ElectionDetail) => {
    setDeleteTarget(election);
    setDeletePassword("");
    setDeleteError("");
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeletingElection(true);
    setDeleteError("");
    try {
      const res = await fetch(`/api/guest/elections/${deleteTarget.id}`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          ...electionAuthHeaders(deleteTarget.id),
        },
        body: JSON.stringify({ password: deletePassword }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeleteError(d.error || "Failed to delete election");
        setDeletingElection(false);
        return;
      }
      clearElectionUnlockToken(deleteTarget.id);
      if (selected?.id === deleteTarget.id) setSelected(null);
      setDeleteTarget(null);
      setDeletePassword("");
      fetchElections();
    } catch {
      setDeleteError("Network error while deleting");
    } finally {
      setDeletingElection(false);
    }
  };

  const openElection = async (id: string) => {
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/guest/elections/${id}`, { headers: electionAuthHeaders(id) });
      if (res.status === 403) {
        const d = await res.json().catch(() => ({}));
        if (d?.requiresPassword) {
          clearElectionUnlockToken(id);
          setPasswordGateElectionId(id);
          setGatePassword("");
          setGateError("");
          return;
        }
      }
      if (res.ok) setSelected(await res.json());
    } catch {
      // ignore
    } finally {
      setDetailLoading(false);
    }
  };

  const refreshDetail = async () => {
    if (!selected) return;
    try {
      const res = await fetch(`/api/guest/elections/${selected.id}`, { headers: electionAuthHeaders(selected.id) });
      if (res.status === 403) {
        const d = await res.json().catch(() => ({}));
        if (d?.requiresPassword) {
          const sid = selected.id;
          clearElectionUnlockToken(sid);
          setSelected(null);
          setPasswordGateElectionId(sid);
          setGatePassword("");
          setGateError("");
          return;
        }
      }
      if (res.ok) setSelected(await res.json());
    } catch {}
  };

  const submitElectionGatePassword = async () => {
    if (!passwordGateElectionId || !gatePassword) return;
    setGateLoading(true);
    setGateError("");
    try {
      const res = await fetch(`/api/guest/elections/${passwordGateElectionId}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: gatePassword }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setGateError(typeof d.error === "string" ? d.error : "Could not unlock");
        return;
      }
      setElectionUnlockToken(passwordGateElectionId, d.token);
      setPasswordGateElectionId(null);
      setGatePassword("");
      setDetailLoading(false);
      setSelected(d.election);
    } catch {
      setGateError("Network error");
    } finally {
      setGateLoading(false);
    }
  };

  const renderDeleteModal = () => {
    if (!deleteTarget) return null;
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm">
        <div className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-2xl max-w-md w-full p-5 sm:p-8 space-y-5">
          <div className="flex items-center gap-3 text-red-600">
            <div className="w-12 h-12 rounded-2xl bg-red-50 flex items-center justify-center shrink-0">
              <IconTrash size={22} />
            </div>
            <div>
              <h3 className="text-lg font-black text-gray-900">Delete Election</h3>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Permanent Action</p>
            </div>
          </div>

          <p className="text-sm text-gray-600 font-medium leading-relaxed">
            Are you sure you want to delete <span className="font-bold text-gray-900">{deleteTarget.title}</span>?
            All associated positions, candidates, voter assignments, and votes will be permanently removed.
          </p>

          {deleteTarget.has_access_password && (
            <div>
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1.5">
                Election Access Password
              </label>
              <input
                type="password"
                autoFocus
                autoComplete="off"
                value={deletePassword}
                onChange={(e) => {
                  setDeletePassword(e.target.value);
                  setDeleteError("");
                }}
                onKeyDown={(e) => e.key === "Enter" && confirmDelete()}
                className="w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-red-500 focus:ring-1 focus:ring-red-500 outline-none transition-all"
                placeholder="Enter election password"
              />
              <p className="text-[11px] text-gray-400 mt-1 font-medium">
                This election is password-protected. Enter its access password to authorize deletion.
              </p>
            </div>
          )}

          {deleteError && (
            <div className="flex items-center gap-2 text-red-600 bg-red-50 p-3 rounded-xl text-sm font-medium">
              <IconAlertCircle size={15} className="shrink-0" />
              <span>{deleteError}</span>
            </div>
          )}

          <div className="flex gap-3 justify-end pt-2">
            <button
              type="button"
              disabled={deletingElection}
              onClick={() => {
                setDeleteTarget(null);
                setDeletePassword("");
                setDeleteError("");
              }}
              className="px-5 py-2.5 rounded-xl text-sm font-bold text-gray-500 hover:bg-gray-100 transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deletingElection || (deleteTarget.has_access_password && !deletePassword.trim())}
              onClick={confirmDelete}
              className="flex items-center gap-2 bg-red-600 text-white px-6 py-2.5 rounded-xl font-bold text-sm hover:bg-red-700 transition-colors disabled:opacity-50 shadow-sm"
            >
              {deletingElection ? <IconLoader2 size={16} className="animate-spin" /> : <IconTrash size={16} />}
              <span>Delete Permanently</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  // ── LIST VIEW ──
  if (!selected) {
    return (
      <div className="p-3 sm:p-6 lg:p-12">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-6xl mx-auto">
          <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 sm:gap-6 mb-8 sm:mb-10">
            <div className="space-y-1 sm:space-y-2">
              <div className="flex items-center gap-3">
                <h2 className="text-3xl sm:text-4xl font-black text-gray-900 dark:text-white tracking-tight">Elections</h2>
              </div>
              <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 font-medium">Manage electoral sessions, candidates, and voter rolls.</p>
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              <button
                type="button"
                onClick={handleToggleHideCompleted}
                disabled={togglingHideCompleted}
                className={`flex items-center gap-2 px-4 py-2.5 sm:py-3 rounded-2xl font-bold text-xs border transition-all cursor-pointer ${
                  hideCompletedElections
                    ? "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/50"
                    : "bg-white text-gray-600 border-gray-200 dark:bg-[#131326] dark:text-gray-300 dark:border-gray-800"
                }`}
                title={
                  hideCompletedElections
                    ? "Completed elections are hidden from the frontend portal"
                    : "Completed elections are visible on the frontend portal"
                }
              >
                {togglingHideCompleted ? (
                  <IconLoader2 size={16} className="animate-spin" />
                ) : hideCompletedElections ? (
                  <IconEyeOff size={16} className="text-amber-600" />
                ) : (
                  <IconEye size={16} className="text-gray-400" />
                )}
                <span>Hide Completed on Portal: <strong>{hideCompletedElections ? "ON" : "OFF"}</strong></span>
              </button>
              <button
                onClick={() => setShowCreate(true)}
                className="flex items-center justify-center gap-2 bg-blue-600 text-white px-5 sm:px-6 py-2.5 sm:py-3 rounded-2xl font-bold text-xs sm:text-sm hover:bg-blue-700 transition-colors shadow-lg shadow-blue-200 dark:shadow-none shrink-0 cursor-pointer"
              >
                <IconPlus size={18} /> New Election
              </button>
            </div>
          </header>

          {/* Create Dialog */}
          <AnimatePresence>
            {showCreate && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="mb-8 overflow-hidden"
              >
                <div className="bg-white dark:bg-[#131326] p-5 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm">
                  <h3 className="text-lg font-black text-gray-900 dark:text-white mb-6">Create Election</h3>
                  <div className="space-y-4">
                    <div>
                      <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Title *</label>
                      <input
                        type="text"
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        placeholder="e.g. 2026 Executive Election"
                        className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-white dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Description</label>
                      <textarea
                        value={newDesc}
                        onChange={(e) => setNewDesc(e.target.value)}
                        placeholder="Optional description..."
                        rows={2}
                        className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-white dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none resize-none"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                        Access password <span className="text-gray-300 dark:text-gray-500 normal-case font-medium">(optional)</span>
                      </label>
                      <p className="text-xs text-gray-400 mt-1 mb-2">
                        If set, anyone opening this election in the admin must enter this password (min 6 characters).
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="password"
                          autoComplete="new-password"
                          value={newAccessPassword}
                          onChange={(e) => { setNewAccessPassword(e.target.value); setCreateError(""); }}
                          placeholder="Leave blank for none"
                          className="w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-white dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                        />
                        <input
                          type="password"
                          autoComplete="new-password"
                          value={newAccessPasswordConfirm}
                          onChange={(e) => { setNewAccessPasswordConfirm(e.target.value); setCreateError(""); }}
                          placeholder="Confirm password"
                          className="w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-white dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                        />
                      </div>
                    </div>

                    {/* Election Type Selector */}
                    <div>
                      <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1">
                        Election Type
                      </label>
                      <p className="text-xs text-gray-400 mb-2.5">
                        Choose whether this election is for executive seats, legislative seats (with multi-select &amp; constituency filtering), or both.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {[
                          {
                            value: "executive" as const,
                            label: "Executive",
                            desc: "Standard single-choice executive positions.",
                            badge: "Default",
                          },
                          {
                            value: "legislative" as const,
                            label: "Legislative",
                            desc: "Supports multi-select & voter eligibility rules.",
                          },
                          {
                            value: "both" as const,
                            label: "Executive & Legislative",
                            desc: "Combined ballot; tag each position individually.",
                          },
                        ].map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setNewElectionType(opt.value)}
                            className={`flex items-start gap-2.5 p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                              newElectionType === opt.value
                                ? "border-blue-600 bg-blue-50/50 dark:bg-blue-950/40 ring-1 ring-blue-600"
                                : "border-gray-200 dark:border-transparent hover:border-gray-300 dark:hover:border-gray-700 bg-white dark:bg-[#1a1a32]"
                            }`}
                          >
                            <div className={`mt-0.5 p-2 rounded-lg shrink-0 ${newElectionType === opt.value ? "bg-blue-600 text-white" : "bg-gray-100 dark:bg-[#252542] text-gray-500 dark:text-gray-400"}`}>
                              {opt.value === "executive" ? <IconCrown size={15} /> : opt.value === "legislative" ? <IconChecklist size={15} /> : <IconBriefcase size={15} />}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-xs font-bold text-gray-900 dark:text-white">{opt.label}</span>
                                {opt.badge && newElectionType === opt.value && (
                                  <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300">{opt.badge}</span>
                                )}
                              </div>
                              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 leading-snug">{opt.desc}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Voter Authentication Method Selector */}
                    <div>
                      <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1">
                        Voter Authentication Method
                      </label>
                      <p className="text-xs text-gray-400 mb-2.5">
                        Choose how accredited voters will identify themselves before receiving their login OTP code.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => setNewVoterAuthType("matric")}
                          className={`flex items-start gap-3 p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                            newVoterAuthType === "matric"
                              ? "border-blue-600 bg-blue-50/50 dark:bg-blue-950/40 ring-1 ring-blue-600"
                              : "border-gray-200 dark:border-transparent hover:border-gray-300 dark:hover:border-gray-700 bg-white dark:bg-[#1a1a32]"
                          }`}
                        >
                          <div className={`mt-0.5 p-2 rounded-lg shrink-0 ${newVoterAuthType === "matric" ? "bg-blue-600 text-white" : "bg-gray-100 dark:bg-[#252542] text-gray-500 dark:text-gray-400"}`}>
                            <IconHash size={16} />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-gray-900 dark:text-white">Matric Number</span>
                              {newVoterAuthType === "matric" && (
                                <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300">Default</span>
                              )}
                            </div>
                            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                              Voters authenticate using their student matric number.
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setNewVoterAuthType("email")}
                          className={`flex items-start gap-3 p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                            newVoterAuthType === "email"
                              ? "border-blue-600 bg-blue-50/50 dark:bg-blue-950/40 ring-1 ring-blue-600"
                              : "border-gray-200 dark:border-transparent hover:border-gray-300 dark:hover:border-gray-700 bg-white dark:bg-[#1a1a32]"
                          }`}
                        >
                          <div className={`mt-0.5 p-2 rounded-lg shrink-0 ${newVoterAuthType === "email" ? "bg-blue-600 text-white" : "bg-gray-100 dark:bg-[#252542] text-gray-500 dark:text-gray-400"}`}>
                            <IconMail size={16} />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-gray-900 dark:text-white">Email Address</span>
                            </div>
                            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                              Voters authenticate using their accredited email address.
                            </p>
                          </div>
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-gray-200 dark:border-transparent bg-gray-50/50 dark:bg-[#1a1a32]">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <IconLock size={14} className="text-gray-600 dark:text-gray-400" />
                            <label htmlFor="guest-hide-results-toggle" className="text-xs font-bold text-gray-900 dark:text-white cursor-pointer">
                              Hide Results from Admin Until Ended
                            </label>
                          </div>
                          <p className="text-xs text-gray-500 dark:text-gray-400">
                            When enabled, live voting scores, tallies, and winners remain hidden from all admins while the election is active. Full results unlock automatically once the election is completed. Once created, this cannot be changed.
                          </p>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                          <input
                            id="guest-hide-results-toggle"
                            type="checkbox"
                            checked={newHideResults}
                            onChange={(e) => setNewHideResults(e.target.checked)}
                            className="sr-only peer"
                          />
                          <div className="w-11 h-6 bg-gray-200 dark:bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                        </label>
                      </div>
                    </div>

                    {/* Email-Click Accreditation Toggle */}
                    <div>
                      <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-gray-200 dark:border-transparent bg-gray-50/50 dark:bg-[#1a1a32]">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <IconCircleCheck size={14} className="text-teal-600 dark:text-teal-400" />
                            <label htmlFor="guest-require-accreditation-toggle" className="text-xs font-bold text-gray-900 dark:text-white cursor-pointer">
                              Require Email-Click Accreditation
                            </label>
                          </div>
                          <p className="text-xs text-gray-500 dark:text-gray-400">
                            When enabled, voters uploaded to this election receive a unique accreditation link via email and must click it before they can authenticate and vote.
                          </p>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                          <input
                            id="guest-require-accreditation-toggle"
                            type="checkbox"
                            checked={newRequireAccreditation}
                            onChange={(e) => setNewRequireAccreditation(e.target.checked)}
                            className="sr-only peer"
                          />
                          <div className="w-11 h-6 bg-gray-200 dark:bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-teal-600"></div>
                        </label>
                      </div>
                    </div>

                    {/* Vote Confirmation Receipt Toggle */}
                    <div>
                      <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-gray-200 dark:border-transparent bg-gray-50/50 dark:bg-[#1a1a32]">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <IconMail size={14} className="text-blue-600 dark:text-blue-400" />
                            <label htmlFor="guest-send-vote-receipt-toggle" className="text-xs font-bold text-gray-900 dark:text-white cursor-pointer">
                              Vote Confirmation Receipt Email
                            </label>
                            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300">
                              Optional
                            </span>
                          </div>
                          <p className="text-xs text-gray-500 dark:text-gray-400">
                            When enabled, voters receive an email confirmation after submitting their ballot with a unique serial number and the candidates they voted for.
                          </p>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                          <input
                            id="guest-send-vote-receipt-toggle"
                            type="checkbox"
                            checked={newSendVoteReceipt}
                            onChange={(e) => setNewSendVoteReceipt(e.target.checked)}
                            className="sr-only peer"
                          />
                          <div className="w-11 h-6 bg-gray-200 dark:bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                        </label>
                      </div>
                    </div>

                    {/* Schedule Fields */}
                    <div>
                      <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-1.5">
                        <IconCalendar size={10} /> Schedule
                        <span className="text-gray-300 dark:text-gray-500 normal-case font-medium">(optional, set later)</span>
                      </label>
                      <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="text-[10px] font-bold text-gray-400">Date</label>
                          <input
                            type="date"
                            value={newDate}
                            min={todayStr()}
                            onChange={(e) => { setNewDate(e.target.value); setCreateError(""); }}
                            className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-white dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-gray-400">Start Time</label>
                          <input
                            type="time"
                            value={newStartTime}
                            onChange={(e) => { setNewStartTime(e.target.value); setCreateError(""); }}
                            className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-white dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-gray-400">End Time</label>
                          <input
                            type="time"
                            value={newEndTime}
                            onChange={(e) => { setNewEndTime(e.target.value); setCreateError(""); }}
                            className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-white dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Validation error */}
                    {createError && (
                      <div className="flex items-center gap-2 text-red-600 bg-red-50 dark:bg-red-950/40 dark:text-red-300 p-3 rounded-xl text-sm font-medium">
                        <IconAlertCircle size={14} /> {createError}
                      </div>
                    )}

                    <div className="flex gap-3 justify-end">
                      <button
                        onClick={() => { setShowCreate(false); setCreateError(""); setNewAccessPassword(""); setNewAccessPasswordConfirm(""); setNewElectionType("executive"); }}
                        className="px-5 py-2.5 rounded-xl text-sm font-bold text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleCreate}
                        disabled={!newTitle.trim() || creating}
                        className="flex items-center gap-2 bg-blue-600 text-white px-6 py-2.5 rounded-xl font-bold text-sm hover:bg-blue-700 disabled:opacity-50 transition-all cursor-pointer"
                      >
                        {creating ? <IconLoader2 size={16} className="animate-spin" /> : <IconPlus size={16} />}
                        Create
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Elections List */}
          {loading ? (
            <div className="flex justify-center py-20">
              <IconLoader2 className="animate-spin text-blue-600" size={32} />
            </div>
          ) : elections.length === 0 ? (
            <div className="text-center py-24 bg-white dark:bg-[#131326] rounded-[3rem] border-2 border-dashed border-gray-100 dark:border-gray-800">
              <IconChecklist size={48} className="mx-auto text-gray-200 dark:text-gray-700 mb-4" />
              <p className="text-gray-400 font-bold">No elections yet</p>
              <p className="text-gray-300 dark:text-gray-600 text-sm mt-1">Create your first electoral session to get started.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {elections.map((election) => {
                const timeTag = computeTimeTag(election);
                return (
                <motion.div
                  key={election.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-white dark:bg-[#131326] p-6 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-gray-50 dark:border-transparent shadow-sm hover:shadow-lg transition-all group"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div
                      className="flex-1 min-w-0 cursor-pointer"
                      onClick={() => openElection(election.id)}
                    >
                      <div className="flex items-center gap-3 mb-2">
                        <h3 className="text-lg font-black text-gray-900 dark:text-white group-hover:text-blue-600 transition-colors truncate">
                          {election.title}
                        </h3>
                        {timeTag && (
                          <span className={`text-[10px] font-bold px-3 py-1 rounded-full ${TIME_TAG_COLORS[timeTag]}`}>
                            {timeTag}
                          </span>
                        )}
                        {election.has_access_password && (
                          <span className="text-[10px] font-bold px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center gap-1 shrink-0" title="Access password required to open">
                            <IconLock size={10} /> Protected
                          </span>
                        )}
                        {election.voter_auth_type === "email" ? (
                          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 flex items-center gap-1 shrink-0" title="Email authentication">
                            <IconMail size={10} /> Email Auth
                          </span>
                        ) : null}
                        {election.election_type === "legislative" ? (
                          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 shrink-0">
                            Legislative
                          </span>
                        ) : election.election_type === "both" ? (
                          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 shrink-0">
                            Exec &amp; Legislative
                          </span>
                        ) : null}
                        {election.require_accreditation && (
                          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 shrink-0">
                            Accreditation
                          </span>
                        )}
                        {election.send_vote_receipt && (
                          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 shrink-0">
                            Vote Receipt
                          </span>
                        )}
                        {election.status === "Completed" && hideCompletedElections && (
                          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center gap-1 shrink-0" title="Completed elections hidden on guest portal">
                            <IconEyeOff size={10} /> Hidden on portal
                          </span>
                        )}
                        {election.is_hidden && (
                          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 flex items-center gap-1 shrink-0" title="Hidden from guest portal">
                            <IconEyeOff size={10} /> Hidden
                          </span>
                        )}
                      </div>
                      {election.description && (
                        <p className="text-sm text-gray-400 dark:text-gray-400 font-medium truncate mb-3">{election.description}</p>
                      )}
                      <div className="flex items-center gap-6 flex-wrap">
                        <span className="text-xs font-bold text-gray-400 flex items-center gap-1.5">
                          <IconBriefcase size={13} /> {election.positions_count} position{election.positions_count !== 1 ? "s" : ""}
                        </span>
                        <span className="text-xs font-bold text-gray-400 flex items-center gap-1.5">
                          <IconCrown size={13} /> {election.candidates_count} candidate{election.candidates_count !== 1 ? "s" : ""}
                        </span>
                        <span className="text-xs font-bold text-gray-400 flex items-center gap-1.5">
                          <IconUsers size={13} /> {election.voters_count} voter{election.voters_count !== 1 ? "s" : ""}
                        </span>
                        {election.election_date && election.start_time && election.end_time && (
                          <span className="text-xs font-bold text-gray-400 flex items-center gap-1.5">
                            <IconCalendar size={13} /> {formatDateNice(election.election_date)}, {formatTime12(election.start_time)} to {formatTime12(election.end_time)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (election.status === "Completed") return;
                          setTogglingId(election.id);
                          const newVal = !election.is_open;
                          const prevOpen = election.is_open;
                          setElections((prev) => prev.map((el) => el.id === election.id ? { ...el, is_open: newVal } : el));
                          try {
                            const res = await fetch(`/api/guest/elections/${election.id}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json", ...electionAuthHeaders(election.id) },
                              body: JSON.stringify({ is_open: newVal }),
                            });
                            if (!res.ok) {
                              const d = await res.json().catch(() => ({}));
                              setElections((prev) =>
                                prev.map((el) => (el.id === election.id ? { ...el, is_open: prevOpen } : el))
                              );
                              if (res.status === 403 && d?.requiresPassword) {
                                setPasswordGateElectionId(election.id);
                                setGatePassword("");
                                setGateError("Enter the access password to change this election.");
                              }
                            }
                          } catch {
                            setElections((prev) =>
                              prev.map((el) => (el.id === election.id ? { ...el, is_open: prevOpen } : el))
                            );
                          }
                          setTogglingId(null);
                        }}
                        disabled={togglingId === election.id || election.status === "Completed"}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          election.status === "Completed"
                            ? "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300"
                            : election.is_open
                              ? "bg-emerald-50 text-emerald-600 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-400"
                              : "bg-gray-50 text-gray-400 hover:bg-gray-100 dark:bg-[#1a1a32] dark:hover:bg-gray-800"
                        } ${(togglingId === election.id || election.status === "Completed") ? "opacity-50 pointer-events-none" : ""}`}
                        title={election.status === "Completed" ? "Completed election" : election.is_open ? "Close election" : "Open election"}
                      >
                        {election.status === "Completed"
                          ? <IconCircleCheck size={18} />
                          : togglingId === election.id
                            ? <IconLoader2 size={18} className="animate-spin" />
                            : election.is_open
                              ? <IconToggleRight size={18} />
                              : <IconToggleLeft size={18} />}
                        {election.status === "Completed" ? "Completed" : election.is_open ? "Open" : "Closed"}
                      </button>
                      <button
                        onClick={() => promptDelete(election)}
                        className="p-2.5 rounded-xl text-gray-300 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-all cursor-pointer"
                        title="Delete"
                      >
                        <IconTrash size={18} />
                      </button>
                      <button
                        onClick={() => openElection(election.id)}
                        className="p-2.5 rounded-xl text-gray-300 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-all cursor-pointer"
                        title="Manage"
                      >
                        <IconChevronRight size={18} />
                      </button>
                    </div>
                  </div>
                </motion.div>
                );
              })}
            </div>
          )}
        </motion.div>

        {renderDeleteModal()}

        {passwordGateElectionId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm">
            <div className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-2xl max-w-md w-full p-5 sm:p-8 space-y-5">
              <div className="flex items-center gap-3 text-blue-600">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 flex items-center justify-center">
                  <IconLock size={22} />
                </div>
                <div>
                  <h3 className="text-lg font-black text-gray-900">Election locked</h3>
                  <p className="text-sm text-gray-500 font-medium">
                    {elections.find((e) => e.id === passwordGateElectionId)?.title || "This election"} requires an access password.
                  </p>
                </div>
              </div>
              <div>
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Password</label>
                <input
                  type="password"
                  autoComplete="off"
                  value={gatePassword}
                  onChange={(e) => { setGatePassword(e.target.value); setGateError(""); }}
                  onKeyDown={(e) => e.key === "Enter" && submitElectionGatePassword()}
                  className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 outline-none"
                  placeholder="Enter access password"
                />
              </div>
              {gateError && (
                <div className="flex items-center gap-2 text-red-600 bg-red-50 p-3 rounded-xl text-sm font-medium">
                  <IconAlertCircle size={14} /> {gateError}
                </div>
              )}
              <div className="flex gap-3 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setPasswordGateElectionId(null);
                    setGatePassword("");
                    setGateError("");
                  }}
                  className="px-5 py-2.5 rounded-xl text-sm font-bold text-gray-500 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={gateLoading || !gatePassword}
                  onClick={submitElectionGatePassword}
                  className="flex items-center gap-2 bg-blue-600 text-white px-6 py-2.5 rounded-xl font-bold text-sm hover:bg-blue-700 disabled:opacity-50"
                >
                  {gateLoading ? <IconLoader2 size={16} className="animate-spin" /> : null}
                  Unlock
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── DETAIL VIEW ──
  if (detailLoading) {
    return (
      <div className="p-4 sm:p-6 lg:p-12 flex items-center justify-center min-h-[60vh]">
        <IconLoader2 className="animate-spin text-blue-600" size={32} />
      </div>
    );
  }

  return (
    <>
      <ElectionDetail
        election={selected}
        onBack={() => {
          clearElectionUnlockToken(selected.id);
          setSelected(null);
          fetchElections();
        }}
        onRefresh={refreshDetail}
        onDelete={() => promptDelete(selected)}
      />
      {renderDeleteModal()}
    </>
  );
}

/* ══════════════════════════════════════════════════════════════════════
   ELECTION DETAIL VIEW
   ══════════════════════════════════════════════════════════════════════ */

function ElectionDetail({
  election,
  onBack,
  onRefresh,
  onDelete,
}: {
  election: ElectionDetail;
  onBack: () => void;
  onRefresh: () => void;
  onDelete?: () => void;
}) {
  const [tab, setTab] = useState<"positions" | "candidates" | "voters" | "results">("positions");
  const [status, setStatus] = useState<Election["status"]>(election.status);
  const [isOpen, setIsOpen] = useState(election.is_open ?? false);
  const [electionType, setElectionType] = useState<"executive" | "legislative" | "both">(election.election_type || "executive");
  const [savingElectionType, setSavingElectionType] = useState(false);
  const [showLiveVoterNames, setShowLiveVoterNames] = useState(election.show_live_voter_names ?? true);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [requireAccreditation, setRequireAccreditation] = useState(election.require_accreditation ?? false);
  const [savingAccreditation, setSavingAccreditation] = useState(false);
  const [sendVoteReceipt, setSendVoteReceipt] = useState(election.send_vote_receipt ?? false);
  const [savingVoteReceipt, setSavingVoteReceipt] = useState(false);
  const [isHidden, setIsHidden] = useState(election.is_hidden ?? false);
  const [savingIsHidden, setSavingIsHidden] = useState(false);
  const [savingControl, setSavingControl] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState(false);
  const [schedDate, setSchedDate] = useState(election.election_date || "");
  const [schedStart, setSchedStart] = useState(election.start_time?.slice(0, 5) || "");
  const [schedEnd, setSchedEnd] = useState(election.end_time?.slice(0, 5) || "");
  const [schedError, setSchedError] = useState("");
  const [schedSaving, setSchedSaving] = useState(false);

  // Sync local state when election prop updates (from silent refresh)
  useEffect(() => {
    setStatus(election.status);
    setIsOpen(election.is_open ?? false);
    setElectionType(election.election_type || "executive");
    setShowLiveVoterNames(election.show_live_voter_names ?? true);
    setRequireAccreditation(election.require_accreditation ?? false);
    setSendVoteReceipt(election.send_vote_receipt ?? false);
    setIsHidden(election.is_hidden ?? false);
    if (!editingSchedule) {
      setSchedDate(election.election_date || "");
      setSchedStart(election.start_time?.slice(0, 5) || "");
      setSchedEnd(election.end_time?.slice(0, 5) || "");
    }
  }, [election]);

  const timeTag = useMemo(() => computeTimeTag(election), [election]);

  const currentControlState = status === "Completed" ? "Completed" : isOpen ? "Open" : "Closed";

  const handleControlStateChange = async (nextState: "Open" | "Closed" | "Completed") => {
    const nextStatus: Election["status"] = nextState === "Completed" ? "Completed" : "Active";
    const nextIsOpen = nextState === "Open";

    setSavingControl(true);
    setStatus(nextStatus);
    setIsOpen(nextIsOpen);

    try {
      await fetch(`/api/guest/elections/${election.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...electionAuthHeaders(election.id) },
        body: JSON.stringify({ status: nextStatus, is_open: nextIsOpen }),
      });
      onRefresh();
    } catch {}
    setSavingControl(false);
  };

  const handleElectionTypeChange = async (nextType: "executive" | "legislative" | "both") => {
    const prev = electionType;
    setElectionType(nextType);
    setSavingElectionType(true);
    try {
      const res = await fetch(`/api/guest/elections/${election.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...electionAuthHeaders(election.id) },
        body: JSON.stringify({ election_type: nextType }),
      });
      if (!res.ok) {
        setElectionType(prev);
      } else {
        onRefresh();
      }
    } catch {
      setElectionType(prev);
    } finally {
      setSavingElectionType(false);
    }
  };

  const handleScheduleSave = async () => {
    setSchedError("");
    const err = validateSchedule(schedDate, schedStart, schedEnd, true);
    if (err) { setSchedError(err); return; }

    setSchedSaving(true);
    const bodyUpdates: Record<string, unknown> = {
      election_date: schedDate,
      start_time: schedStart,
      end_time: schedEnd,
    };

    if (status === "Completed" || election.status === "Completed") {
      bodyUpdates.status = "Active";
      bodyUpdates.is_open = true;
      setStatus("Active");
      setIsOpen(true);
    }

    const res = await fetch(`/api/guest/elections/${election.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...electionAuthHeaders(election.id) },
      body: JSON.stringify(bodyUpdates),
    });
    if (res.ok) {
      setEditingSchedule(false);
      setSchedError("");
      onRefresh();
    } else {
      const d = await res.json();
      setSchedError(d.error || "Failed to update schedule");
    }
    setSchedSaving(false);
  };

  const handleToggleLiveVoterNames = async () => {
    const next = !showLiveVoterNames;
    setShowLiveVoterNames(next);
    setSavingPrivacy(true);
    try {
      const res = await fetch(`/api/guest/elections/${election.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...electionAuthHeaders(election.id) },
        body: JSON.stringify({ show_live_voter_names: next }),
      });
      if (!res.ok) {
        setShowLiveVoterNames(!next);
      } else {
        onRefresh();
      }
    } catch {
      setShowLiveVoterNames(!next);
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleToggleRequireAccreditation = async () => {
    const next = !requireAccreditation;
    setRequireAccreditation(next);
    setSavingAccreditation(true);
    try {
      const res = await fetch(`/api/guest/elections/${election.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...electionAuthHeaders(election.id) },
        body: JSON.stringify({ require_accreditation: next }),
      });
      if (!res.ok) {
        setRequireAccreditation(!next);
      } else {
        onRefresh();
      }
    } catch {
      setRequireAccreditation(!next);
    } finally {
      setSavingAccreditation(false);
    }
  };

  const handleToggleSendVoteReceipt = async () => {
    const next = !sendVoteReceipt;
    setSendVoteReceipt(next);
    setSavingVoteReceipt(true);
    try {
      const res = await fetch(`/api/guest/elections/${election.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...electionAuthHeaders(election.id) },
        body: JSON.stringify({ send_vote_receipt: next }),
      });
      if (!res.ok) {
        setSendVoteReceipt(!next);
      } else {
        onRefresh();
      }
    } catch {
      setSendVoteReceipt(!next);
    } finally {
      setSavingVoteReceipt(false);
    }
  };

  const handleToggleIsHidden = async () => {
    const next = !isHidden;
    setIsHidden(next);
    setSavingIsHidden(true);
    try {
      const res = await fetch(`/api/guest/elections/${election.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...electionAuthHeaders(election.id) },
        body: JSON.stringify({ is_hidden: next }),
      });
      if (!res.ok) {
        setIsHidden(!next);
      } else {
        onRefresh();
      }
    } catch {
      setIsHidden(!next);
    } finally {
      setSavingIsHidden(false);
    }
  };

  const handleClearSchedule = async () => {
    setSchedSaving(true);
    const res = await fetch(`/api/guest/elections/${election.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...electionAuthHeaders(election.id) },
      body: JSON.stringify({ election_date: null, start_time: null, end_time: null }),
    });
    if (res.ok) {
      setSchedDate("");
      setSchedStart("");
      setSchedEnd("");
      setEditingSchedule(false);
      onRefresh();
    }
    setSchedSaving(false);
  };

  const TABS = [
    { key: "positions" as const, label: "Positions", icon: IconBriefcase, count: election.positions.length },
    { key: "candidates" as const, label: "Candidates", icon: IconCrown, count: election.candidates.length },
    { key: "voters" as const, label: "Voters", icon: IconUsers, count: election.voters.length },
    { key: "results" as const, label: "Results", icon: IconChartBar, count: null },
  ];

  return (
    <div className="p-3 sm:p-6 lg:p-12">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-6xl mx-auto">
        {/* Back + Header */}
        <button onClick={onBack} className="flex items-center gap-2 text-xs sm:text-sm font-bold text-gray-400 hover:text-blue-600 mb-4 sm:mb-6 transition-colors cursor-pointer">
          <IconArrowLeft size={16} /> Back to Elections
        </button>

        <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <h2 className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white tracking-tight break-words">{election.title}</h2>
              {timeTag && (
                <span className={`text-[10px] font-bold px-3 py-1 rounded-full shrink-0 ${TIME_TAG_COLORS[timeTag]}`}>
                  {timeTag}
                </span>
              )}
              <span className="text-[10px] font-bold px-3 py-1 rounded-full shrink-0 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 flex items-center gap-1">
                {election.voter_auth_type === "email" ? <IconMail size={11} /> : <IconHash size={11} />}
                Auth: {election.voter_auth_type === "email" ? "Email Address" : "Matric Number"}
              </span>
              <CustomDropdown
                value={electionType}
                disabled={savingElectionType}
                onChange={(val) => handleElectionTypeChange(val as "executive" | "legislative" | "both")}
                options={[
                  { value: "executive", label: "Type: Executive" },
                  { value: "legislative", label: "Type: Legislative" },
                  { value: "both", label: "Type: Exec & Legislative" },
                ]}
                buttonClassName={`!text-[10px] !font-bold !px-3 !py-1 !rounded-full !border-0 ${
                  electionType === "legislative"
                    ? "!bg-teal-50 dark:!bg-teal-950/40 !text-teal-700 dark:!text-teal-300"
                    : electionType === "both"
                      ? "!bg-purple-50 dark:!bg-purple-950/40 !text-purple-700 dark:!text-purple-300"
                      : "!bg-slate-100 dark:!bg-slate-800 !text-slate-700 dark:!text-slate-300"
                }`}
              />
            </div>
            {election.description && <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 font-medium mt-1">{election.description}</p>}
          </div>
          <div className="flex items-center gap-3 self-start sm:self-auto shrink-0">
            <CustomDropdown
              value={currentControlState}
              disabled={savingControl}
              align="right"
              onChange={(val) => handleControlStateChange(val as "Open" | "Closed" | "Completed")}
              options={[
                { value: "Open", label: "Open" },
                { value: "Closed", label: "Closed" },
                { value: "Completed", label: "Completed" },
              ]}
              buttonClassName={`!px-4 !py-2.5 !rounded-xl !text-xs !font-black uppercase tracking-widest !border-0 ${
                currentControlState === "Open"
                  ? "!bg-emerald-50 !text-emerald-700 dark:!bg-emerald-950/40 dark:!text-emerald-400"
                  : currentControlState === "Closed"
                    ? "!bg-gray-100 !text-gray-500 dark:!bg-[#1a1a32] dark:!text-gray-400"
                    : "!bg-blue-50 !text-blue-700 dark:!bg-blue-950/40 dark:!text-blue-300"
              }`}
            />
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="px-3.5 py-2.5 rounded-xl text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 hover:text-red-700 dark:bg-red-950/30 dark:text-red-400 dark:hover:bg-red-900/40 transition-colors flex items-center gap-1.5 cursor-pointer"
                title="Delete Election"
              >
                <IconTrash size={15} />
                <span>Delete</span>
              </button>
            )}
          </div>
        </header>

        <div className="bg-white dark:bg-[#131326] p-4 sm:p-6 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm mb-6 sm:mb-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-widest">Ballot Activity Privacy</h3>
              <p className="mt-1 text-xs sm:text-sm font-medium text-gray-500 dark:text-gray-400">
                Toggle voter names in the voting booth sidebar animation feed.
              </p>
            </div>
            <button
              onClick={handleToggleLiveVoterNames}
              disabled={savingPrivacy}
              className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black uppercase tracking-wider transition-all self-start sm:self-auto shrink-0 cursor-pointer ${
                showLiveVoterNames
                  ? "bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-300"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-[#1a1a32] dark:text-gray-400"
              } ${savingPrivacy ? "opacity-50 cursor-not-allowed" : ""}`}
            >
              {showLiveVoterNames ? <IconToggleRight size={16} /> : <IconToggleLeft size={16} />}
              {showLiveVoterNames ? "Names On" : "Names Off"}
            </button>
          </div>
          <div className="mt-5 pt-5 border-t border-gray-100 dark:border-gray-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-widest">Email-Click Accreditation</h3>
              <p className="mt-1 text-xs sm:text-sm font-medium text-gray-500 dark:text-gray-400">
                Require voters to click their unique accreditation link sent by email before they can log in to vote.
              </p>
            </div>
            <button
              onClick={handleToggleRequireAccreditation}
              disabled={savingAccreditation}
              className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black uppercase tracking-wider transition-all self-start sm:self-auto shrink-0 cursor-pointer ${
                requireAccreditation
                  ? "bg-teal-50 text-teal-700 hover:bg-teal-100 dark:bg-teal-950/40 dark:text-teal-300"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-[#1a1a32] dark:text-gray-400"
              } ${savingAccreditation ? "opacity-50 cursor-not-allowed" : ""}`}
            >
              {requireAccreditation ? <IconToggleRight size={16} /> : <IconToggleLeft size={16} />}
              {requireAccreditation ? "Required" : "Not Required"}
            </button>
          </div>
          <div className="mt-5 pt-5 border-t border-gray-100 dark:border-gray-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-widest">Vote Confirmation Receipt</h3>
              <p className="mt-1 text-xs sm:text-sm font-medium text-gray-500 dark:text-gray-400">
                Email voters a confirmation receipt containing a unique serial number and the candidates they selected after submitting their vote.
              </p>
            </div>
            <button
              onClick={handleToggleSendVoteReceipt}
              disabled={savingVoteReceipt}
              className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black uppercase tracking-wider transition-all self-start sm:self-auto shrink-0 cursor-pointer ${
                sendVoteReceipt
                  ? "bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-300"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-[#1a1a32] dark:text-gray-400"
              } ${savingVoteReceipt ? "opacity-50 cursor-not-allowed" : ""}`}
            >
              {sendVoteReceipt ? <IconToggleRight size={16} /> : <IconToggleLeft size={16} />}
              {sendVoteReceipt ? "Enabled" : "Disabled"}
            </button>
          </div>
        </div>

        {/* Portal Visibility Card */}
        <div className="bg-white dark:bg-[#131326] p-4 sm:p-6 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm mb-6 sm:mb-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-widest">Portal Visibility</h3>
              <p className="mt-1 text-xs sm:text-sm font-medium text-gray-500 dark:text-gray-400">
                Hide or show this election on the public guest electoral portal.
              </p>
            </div>
            <button
              onClick={handleToggleIsHidden}
              disabled={savingIsHidden}
              className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black uppercase tracking-wider transition-all self-start sm:self-auto shrink-0 cursor-pointer ${
                isHidden
                  ? "bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300"
                  : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300"
              } ${savingIsHidden ? "opacity-50 cursor-not-allowed" : ""}`}
            >
              {isHidden ? <IconEyeOff size={16} /> : <IconEye size={16} />}
              {isHidden ? "Hidden from Portal" : "Visible on Portal"}
            </button>
          </div>
        </div>

        {/* Schedule Card */}
        <div className="bg-white dark:bg-[#131326] p-4 sm:p-6 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm mb-6 sm:mb-8">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-widest flex items-center gap-2">
              <IconStopwatch size={14} className="text-blue-500" /> Schedule
            </h3>
            {!editingSchedule && (
              <button
                onClick={() => {
                  setSchedDate(election.election_date || "");
                  setSchedStart(election.start_time?.slice(0, 5) || "");
                  setSchedEnd(election.end_time?.slice(0, 5) || "");
                  setSchedError("");
                  setEditingSchedule(true);
                }}
                className="flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 transition-colors cursor-pointer"
              >
                <IconPencil size={12} /> {election.election_date ? "Edit" : "Set Schedule"}
              </button>
            )}
          </div>

          {!editingSchedule ? (
            election.election_date && election.start_time && election.end_time ? (
              <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                <div className="flex items-center gap-2">
                  <IconCalendar size={16} className="text-gray-400" />
                  <span className="text-xs sm:text-sm font-bold text-gray-700 dark:text-gray-200">{formatDateNice(election.election_date)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <IconClock size={16} className="text-gray-400" />
                  <span className="text-xs sm:text-sm font-bold text-gray-700 dark:text-gray-200">{formatTime12(election.start_time.slice(0, 5))}</span>
                  <span className="text-gray-400 text-xs font-semibold">to</span>
                  <span className="text-xs sm:text-sm font-bold text-gray-700 dark:text-gray-200">{formatTime12(election.end_time.slice(0, 5))}</span>
                </div>
                {timeTag === "Live" && (
                  <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 rounded-full animate-pulse">
                    <span className="w-2 h-2 bg-emerald-500 rounded-full" /> Live Now
                  </span>
                )}
              </div>
            ) : (
              <p className="text-xs sm:text-sm text-gray-400 font-medium">No schedule set. Click &quot;Set Schedule&quot; to pick a date and time.</p>
            )
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                <div>
                  <label className="text-[10px] font-bold text-gray-400">Election Date</label>
                  <input
                    type="date"
                    value={schedDate}
                    min={election.election_date ? undefined : todayStr()}
                    onChange={(e) => { setSchedDate(e.target.value); setSchedError(""); }}
                    className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-white dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-400">Start Time</label>
                  <input
                    type="time"
                    value={schedStart}
                    onChange={(e) => { setSchedStart(e.target.value); setSchedError(""); }}
                    className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-white dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-400">End Time</label>
                  <input
                    type="time"
                    value={schedEnd}
                    onChange={(e) => { setSchedEnd(e.target.value); setSchedError(""); }}
                    className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-white dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                  />
                </div>
              </div>

              {schedError && (
                <div className="flex items-center gap-2 text-red-600 bg-red-50 dark:bg-red-950/40 dark:text-red-300 p-3 rounded-xl text-sm font-medium">
                  <IconAlertCircle size={14} /> {schedError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                <button
                  onClick={handleScheduleSave}
                  disabled={schedSaving}
                  className="flex items-center gap-2 bg-blue-600 text-white px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm hover:bg-blue-700 disabled:opacity-50 transition-all cursor-pointer"
                >
                  {schedSaving ? <IconLoader2 size={14} className="animate-spin" /> : <IconCircleCheck size={14} />}
                  Save Schedule
                </button>
                <button
                  onClick={() => { setEditingSchedule(false); setSchedError(""); }}
                  className="px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer"
                >
                  Cancel
                </button>
                {election.election_date && (
                  <button
                    onClick={handleClearSchedule}
                    disabled={schedSaving}
                    className="ml-auto text-xs font-bold text-red-400 hover:text-red-600 transition-colors cursor-pointer"
                  >
                    Clear Schedule
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1.5 sm:gap-2 bg-white dark:bg-[#131326] p-1.5 rounded-2xl border border-gray-100 dark:border-transparent shadow-sm mb-6 sm:mb-8 w-full sm:w-fit overflow-x-auto no-scrollbar">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`shrink-0 flex items-center gap-1.5 sm:gap-2 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-xl text-[11px] sm:text-xs font-black uppercase tracking-wider sm:tracking-widest whitespace-nowrap transition-all cursor-pointer ${
                tab === t.key
                  ? "bg-blue-600 text-white shadow-lg shadow-blue-200 dark:shadow-none"
                  : "text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-white/5"
              }`}
            >
              <t.icon size={14} />
              {t.label}
              {t.count !== null && (
                <span className={`ml-1 text-[10px] px-1.5 py-0.5 rounded-full ${tab === t.key ? "bg-white/20" : "bg-gray-100 dark:bg-[#1a1a32] text-gray-600 dark:text-gray-300"}`}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        {tab === "positions" && (
          <PositionsTab
            electionId={election.id}
            electionType={electionType}
            positions={election.positions}
            voters={election.voters}
            onRefresh={onRefresh}
          />
        )}
        {tab === "candidates" && (
          <CandidatesTab electionId={election.id} positions={election.positions} candidates={election.candidates} onRefresh={onRefresh} />
        )}
        {tab === "voters" && (
          <VotersTab
            electionId={election.id}
            electionTitle={election.title}
            startTime={election.start_time}
            endTime={election.end_time}
            requireAccreditation={requireAccreditation}
            voters={election.voters}
            ballotsCounted={election.ballots_counted}
            onRefresh={onRefresh}
          />
        )}
        {tab === "results" && (
          <ResultsTab electionId={election.id} />
        )}
      </motion.div>
    </div>
  );
}

/* ── Positions Tab ── */
function formatSelectionRule(allowMultiple?: boolean, min?: number, max?: number) {
  if (!allowMultiple) return "Single choice";
  const mn = min ?? 1;
  const mx = max ?? 2;
  if (mn === mx) return `Multi-select, Pick ${mn}`;
  if (mn === 0) return `Multi-select, Up to ${mx}`;
  return `Multi-select, Min ${mn} to Max ${mx}`;
}

function validateSelectionInputs(allowMultiple: boolean, minStr: string, maxStr: string):
  | { ok: true; min_selections: number; max_selections: number }
  | { ok: false; error: string } {
  if (!allowMultiple) return { ok: true, min_selections: 1, max_selections: 1 };
  const minSel = Number(minStr);
  const maxSel = Number(maxStr);
  if (minStr.trim() === "" || maxStr.trim() === "" || !Number.isInteger(minSel) || !Number.isInteger(maxSel)) {
    return { ok: false, error: "Min and max selections must be whole numbers." };
  }
  if (minSel < 0) return { ok: false, error: "Minimum selections cannot be negative." };
  if (maxSel < 1) return { ok: false, error: "Maximum selections must be at least 1." };
  if (minSel > maxSel) return { ok: false, error: "Minimum selections cannot exceed maximum selections." };
  return { ok: true, min_selections: minSel, max_selections: maxSel };
}

function PositionsTab({
  electionId,
  electionType,
  positions,
  voters,
  onRefresh,
}: {
  electionId: string;
  electionType: "executive" | "legislative" | "both";
  positions: Position[];
  voters: Voter[];
  onRefresh: () => void;
}) {
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [positionType, setPositionType] = useState<"executive" | "legislative">(
    electionType === "legislative" ? "legislative" : "executive"
  );
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [minSelections, setMinSelections] = useState("1");
  const [maxSelections, setMaxSelections] = useState("2");
  const [eligibleLevels, setEligibleLevels] = useState<string[]>([]);
  const [eligibleDepartments, setEligibleDepartments] = useState<string[]>([]);
  const [eligibleConstituencies, setEligibleConstituencies] = useState<string[]>([]);
  const [addError, setAddError] = useState("");
  const [adding, setAdding] = useState(false);
  const [items, setItems] = useState<Position[]>(positions);
  const [editing, setEditing] = useState<Position | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editPositionType, setEditPositionType] = useState<"executive" | "legislative">("executive");
  const [editAllowMultiple, setEditAllowMultiple] = useState(false);
  const [editMinSelections, setEditMinSelections] = useState("1");
  const [editMaxSelections, setEditMaxSelections] = useState("2");
  const [editEligibleLevels, setEditEligibleLevels] = useState<string[]>([]);
  const [editEligibleDepartments, setEditEligibleDepartments] = useState<string[]>([]);
  const [editEligibleConstituencies, setEditEligibleConstituencies] = useState<string[]>([]);
  const [editError, setEditError] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const availableLevels = useMemo(
    () => Array.from(new Set(voters.map((v) => v.level?.trim()).filter((x): x is string => Boolean(x)))).sort(),
    [voters]
  );
  const availableDepartments = useMemo(
    () => Array.from(new Set(voters.map((v) => v.department?.trim()).filter((x): x is string => Boolean(x)))).sort(),
    [voters]
  );
  const availableConstituencies = useMemo(
    () => Array.from(new Set(voters.map((v) => v.constituency?.trim()).filter((x): x is string => Boolean(x)))).sort(),
    [voters]
  );

  useEffect(() => {
    setItems(positions);
  }, [positions]);

  useEffect(() => {
    if (electionType === "legislative") {
      setPositionType("legislative");
    } else if (electionType === "executive") {
      setPositionType("executive");
      setAllowMultiple(false);
      setMinSelections("1");
      setMaxSelections("2");
      setEligibleLevels([]);
      setEligibleDepartments([]);
      setEligibleConstituencies([]);
    }
  }, [electionType]);

  const effectiveAddPosType: "executive" | "legislative" =
    electionType === "both" ? positionType : electionType === "legislative" ? "legislative" : "executive";
  const showAddLegislativeControls = effectiveAddPosType === "legislative";

  const hasExistingLegislativeConfig = Boolean(
    editing?.allow_multiple ||
      (editing?.eligible_levels && editing.eligible_levels.length > 0) ||
      (editing?.eligible_departments && editing.eligible_departments.length > 0) ||
      (editing?.eligible_constituencies && editing.eligible_constituencies.length > 0)
  );
  const showEditLegislativeControls =
    electionType === "legislative" ||
    (electionType === "both" && editPositionType === "legislative") ||
    (electionType === "executive" && hasExistingLegislativeConfig);

  const handleAdd = async () => {
    if (!title.trim()) return;
    setAddError("");
    const effAllowMultiple = showAddLegislativeControls ? allowMultiple : false;
    const v = validateSelectionInputs(effAllowMultiple, minSelections, maxSelections);
    if (!v.ok) {
      setAddError(v.error);
      return;
    }
    setAdding(true);
    const res = await fetch(`/api/guest/elections/${electionId}/positions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...electionAuthHeaders(electionId) },
      body: JSON.stringify({
        title: title.trim(),
        description: desc.trim() || null,
        sort_order: items.length,
        position_type: effectiveAddPosType,
        allow_multiple: effAllowMultiple,
        min_selections: v.min_selections,
        max_selections: v.max_selections,
        eligible_levels: showAddLegislativeControls ? eligibleLevels : [],
        eligible_departments: showAddLegislativeControls ? eligibleDepartments : [],
        eligible_constituencies: showAddLegislativeControls ? eligibleConstituencies : [],
      }),
    });
    if (res.ok) {
      const created = await res.json();
      setItems((prev) => [...prev, created]);
      setTitle("");
      setDesc("");
      setAllowMultiple(false);
      setMinSelections("1");
      setMaxSelections("2");
      setEligibleLevels([]);
      setEligibleDepartments([]);
      setEligibleConstituencies([]);
      setAddError("");
      onRefresh();
    } else {
      const d = await res.json().catch(() => ({}));
      setAddError(d.error || "Failed to add position.");
    }
    setAdding(false);
  };

  const handleDelete = async (positionId: string) => {
    if (!(await showConfirm("Delete this position and all its candidates?"))) return;
    const prevItems = items;
    setItems((prev) => prev.filter((pos) => pos.id !== positionId));
    const res = await fetch(`/api/guest/elections/${electionId}/positions?position_id=${positionId}`, {
      method: "DELETE",
      headers: electionAuthHeaders(electionId),
    });
    if (!res.ok) {
      setItems(prevItems);
      return;
    }
    onRefresh();
  };

  const openEdit = (pos: Position) => {
    setEditing(pos);
    setEditTitle(pos.title);
    setEditDesc(pos.description || "");
    const posType: "executive" | "legislative" =
      electionType === "legislative"
        ? "legislative"
        : pos.position_type === "legislative"
          ? "legislative"
          : "executive";
    setEditPositionType(posType);
    const multi = Boolean(pos.allow_multiple);
    setEditAllowMultiple(multi);
    setEditMinSelections(String(multi ? (pos.min_selections ?? 1) : 1));
    setEditMaxSelections(String(multi ? Math.max(1, pos.max_selections ?? 1) : 2));
    setEditEligibleLevels(pos.eligible_levels || []);
    setEditEligibleDepartments(pos.eligible_departments || []);
    setEditEligibleConstituencies(pos.eligible_constituencies || []);
    setEditError("");
  };

  const handleEditSave = async () => {
    if (!editing || !editTitle.trim()) return;
    setEditError("");
    const effectiveEditPosType: "executive" | "legislative" =
      electionType === "both" ? editPositionType : electionType === "legislative" ? "legislative" : "executive";
    const effEditAllowMultiple = showEditLegislativeControls ? editAllowMultiple : false;
    const v = validateSelectionInputs(effEditAllowMultiple, editMinSelections, editMaxSelections);
    if (!v.ok) {
      setEditError(v.error);
      return;
    }
    setSavingEdit(true);
    const payload = {
      position_id: editing.id,
      title: editTitle.trim(),
      description: editDesc.trim() || null,
      position_type: effectiveEditPosType,
      allow_multiple: effEditAllowMultiple,
      min_selections: v.min_selections,
      max_selections: v.max_selections,
      eligible_levels: showEditLegislativeControls ? editEligibleLevels : [],
      eligible_departments: showEditLegislativeControls ? editEligibleDepartments : [],
      eligible_constituencies: showEditLegislativeControls ? editEligibleConstituencies : [],
    };
    const prevItems = items;
    setItems((prev) =>
      prev.map((pos) =>
        pos.id === editing.id
          ? {
              ...pos,
              title: payload.title,
              description: payload.description,
              position_type: payload.position_type,
              allow_multiple: payload.allow_multiple,
              min_selections: payload.min_selections,
              max_selections: payload.max_selections,
              eligible_levels: payload.eligible_levels,
              eligible_departments: payload.eligible_departments,
              eligible_constituencies: payload.eligible_constituencies,
            }
          : pos
      )
    );
    const res = await fetch(`/api/guest/elections/${electionId}/positions`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...electionAuthHeaders(electionId) },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setEditError(d.error || "Failed to update position.");
      setItems(prevItems);
      setSavingEdit(false);
      return;
    }
    setEditing(null);
    setSavingEdit(false);
    onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Add form */}
      <div className="bg-white dark:bg-[#131326] p-4 sm:p-6 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-widest">Add Position</h3>
          {electionType === "both" && (
            <div className="inline-flex items-center p-1 rounded-xl bg-gray-100 dark:bg-[#1a1a32]">
              <button
                type="button"
                onClick={() => {
                  setPositionType("executive");
                  setAllowMultiple(false);
                  setEligibleLevels([]);
                  setEligibleDepartments([]);
                  setEligibleConstituencies([]);
                  setAddError("");
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  positionType === "executive"
                    ? "bg-white dark:bg-[#131326] text-gray-900 dark:text-white shadow-sm"
                    : "text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
                }`}
              >
                Executive
              </button>
              <button
                type="button"
                onClick={() => {
                  setPositionType("legislative");
                  setAddError("");
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  positionType === "legislative"
                    ? "bg-teal-600 text-white shadow-sm"
                    : "text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
                }`}
              >
                Legislative
              </button>
            </div>
          )}
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => { setTitle(e.target.value); setAddError(""); }}
            placeholder={showAddLegislativeControls ? "e.g. 200 Level Constituency Rep" : "e.g. President"}
            className="flex-1 px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-white dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
          />
          <input
            type="text"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Description (optional)"
            className="flex-1 px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-white dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
          />
          <button
            onClick={handleAdd}
            disabled={!title.trim() || adding}
            className="flex items-center justify-center gap-2 bg-blue-600 text-white px-6 py-3 rounded-xl font-bold text-sm hover:bg-blue-700 disabled:opacity-50 transition-all shrink-0 cursor-pointer"
          >
            {adding ? <IconLoader2 size={16} className="animate-spin" /> : <IconPlus size={16} />}
            Add
          </button>
        </div>

        {/* Multi-select voting rule & Voter eligibility (Legislative positions only) */}
        {showAddLegislativeControls && (
          <>
            <div className="p-4 rounded-2xl border border-gray-100 dark:border-gray-800 bg-gray-50/70 dark:bg-[#1a1a32]/50 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <label htmlFor="guest-add-pos-multiselect" className="text-xs font-bold text-gray-900 dark:text-white cursor-pointer">
                    Allow Multiple Selections (Multi-Select)
                  </label>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    Enable voters to pick more than one candidate for this position within a min/max limit.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    id="guest-add-pos-multiselect"
                    type="checkbox"
                    checked={allowMultiple}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setAllowMultiple(checked);
                      setAddError("");
                      if (checked && Number(maxSelections) < 1) setMaxSelections("1");
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-200 dark:bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                </label>
              </div>

              {allowMultiple && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-gray-200/70 dark:border-gray-800 items-end">
                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Min Votes</label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={minSelections}
                      onChange={(e) => { setMinSelections(e.target.value); setAddError(""); }}
                      className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#131326] text-sm font-bold text-gray-900 dark:text-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Max Votes</label>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={maxSelections}
                      onChange={(e) => { setMaxSelections(e.target.value); setAddError(""); }}
                      className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#131326] text-sm font-bold text-gray-900 dark:text-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                    />
                  </div>
                  <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 px-3 py-2.5 rounded-xl">
                    {(() => {
                      const mn = Number(minSelections);
                      const mx = Number(maxSelections);
                      if (!Number.isInteger(mn) || !Number.isInteger(mx) || mn > mx || mx < 1 || mn < 0) {
                        return "Enter valid min (≥ 0) and max (≥ 1, ≥ min)";
                      }
                      if (mn === mx) return `Voters must pick exactly ${mn} candidate${mn === 1 ? "" : "s"}`;
                      if (mn === 0) return `Voters can pick up to ${mx} candidate${mx === 1 ? "" : "s"}`;
                      return `Voters can pick ${mn} to ${mx} candidates`;
                    })()}
                  </div>
                </div>
              )}
            </div>

            <EligibilitySelector
              eligibleLevels={eligibleLevels}
              eligibleDepartments={eligibleDepartments}
              eligibleConstituencies={eligibleConstituencies}
              onChangeLevels={setEligibleLevels}
              onChangeDepartments={setEligibleDepartments}
              onChangeConstituencies={setEligibleConstituencies}
              availableLevels={availableLevels}
              availableDepartments={availableDepartments}
              availableConstituencies={availableConstituencies}
            />
          </>
        )}

        {addError && (
          <div className="flex items-center gap-2 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 p-3 rounded-xl text-xs font-semibold">
            <IconAlertCircle size={14} /> {addError}
          </div>
        )}

        {items.length > 0 && (
          <p className="text-xs text-gray-400 font-medium">
            Use the edit and delete actions on each position card to manage existing positions.
          </p>
        )}
      </div>

      {/* Positions list */}
      {items.length === 0 ? (
        <div className="text-center py-16 bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border-2 border-dashed border-gray-100 dark:border-gray-800">
          <IconBriefcase size={32} className="mx-auto text-gray-200 dark:text-gray-700 mb-3" />
          <p className="text-gray-400 font-bold text-sm">No positions added yet</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((pos, i) => (
            <div key={pos.id} className="bg-white dark:bg-[#131326] p-4 sm:p-6 rounded-2xl sm:rounded-[1.5rem] border border-gray-50 dark:border-transparent shadow-sm group">
              <div className="flex items-start justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black text-gray-300 dark:text-gray-600">#{i + 1}</span>
                  <h4 className="font-bold text-gray-900 dark:text-white">{pos.title}</h4>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEdit(pos)}
                    className="p-1.5 rounded-lg text-gray-300 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-all cursor-pointer"
                    title="Edit position"
                  >
                    <IconPencil size={14} />
                  </button>
                  <button
                    onClick={() => handleDelete(pos.id)}
                    className="p-1.5 rounded-lg text-gray-300 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-all cursor-pointer"
                    title="Delete position"
                  >
                    <IconTrash size={14} />
                  </button>
                </div>
              </div>
              {pos.description && <p className="text-xs text-gray-400 font-medium mb-2.5">{pos.description}</p>}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(electionType === "both" || pos.position_type === "legislative") && (
                  <span
                    className={`inline-flex items-center text-[10px] font-bold px-2.5 py-1 rounded-full ${
                      pos.position_type === "legislative"
                        ? "bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {pos.position_type === "legislative" ? "Legislative" : "Executive"}
                  </span>
                )}
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full ${
                    pos.allow_multiple
                      ? "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/40"
                      : "bg-gray-100 dark:bg-white/5 text-gray-500 dark:text-gray-400"
                  }`}
                >
                  <IconChecklist size={11} />
                  {formatSelectionRule(pos.allow_multiple, pos.min_selections, pos.max_selections)}
                </span>
                {pos.eligible_levels && pos.eligible_levels.length > 0 && (
                  <span className="inline-flex items-center text-[10px] font-bold px-2.5 py-1 rounded-full bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border border-teal-200/70 dark:border-teal-800/40">
                    Level: {pos.eligible_levels.join(", ")}
                  </span>
                )}
                {pos.eligible_departments && pos.eligible_departments.length > 0 && (
                  <span className="inline-flex items-center text-[10px] font-bold px-2.5 py-1 rounded-full bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border border-teal-200/70 dark:border-teal-800/40">
                    Dept: {pos.eligible_departments.join(", ")}
                  </span>
                )}
                {pos.eligible_constituencies && pos.eligible_constituencies.length > 0 && (
                  <span className="inline-flex items-center text-[10px] font-bold px-2.5 py-1 rounded-full bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border border-teal-200/70 dark:border-teal-800/40">
                    Constituency: {pos.eligible_constituencies.join(", ")}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <AnimatePresence>
        {editing && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/40 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl border border-gray-100 dark:border-transparent"
            >
              <div className="flex items-center justify-between mb-5">
                <h3 className="text-xl font-black text-gray-900 dark:text-white">Edit Position</h3>
                <button onClick={() => setEditing(null)} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer">
                  <IconX size={18} />
                </button>
              </div>
              <div className="space-y-4">
                {electionType === "both" && (
                  <div className="flex items-center justify-between gap-3">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Position Type</label>
                    <div className="inline-flex items-center p-1 rounded-xl bg-gray-100 dark:bg-[#1a1a32]">
                      <button
                        type="button"
                        onClick={() => {
                          setEditPositionType("executive");
                          setEditAllowMultiple(false);
                          setEditEligibleLevels([]);
                          setEditEligibleDepartments([]);
                          setEditEligibleConstituencies([]);
                          setEditError("");
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          editPositionType === "executive"
                            ? "bg-white dark:bg-[#131326] text-gray-900 dark:text-white shadow-sm"
                            : "text-gray-500"
                        }`}
                      >
                        Executive
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditPositionType("legislative");
                          setEditError("");
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          editPositionType === "legislative"
                            ? "bg-teal-600 text-white shadow-sm"
                            : "text-gray-500"
                        }`}
                      >
                        Legislative
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Position Title *</label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-white dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Description</label>
                  <textarea
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    rows={3}
                    className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-white dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none resize-none"
                  />
                </div>

                {/* Multi-select voting rule & Voter eligibility in edit modal */}
                {showEditLegislativeControls && (
                  <>
                    <div className="p-4 rounded-2xl border border-gray-100 dark:border-gray-800 bg-gray-50/70 dark:bg-[#1a1a32]/50 space-y-3">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <label htmlFor="guest-edit-pos-multiselect" className="text-xs font-bold text-gray-900 dark:text-white cursor-pointer">
                            Allow Multiple Selections
                          </label>
                          <p className="text-[11px] text-gray-500 mt-0.5">
                            Let voters choose multiple candidates for this position.
                          </p>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer shrink-0">
                          <input
                            id="guest-edit-pos-multiselect"
                            type="checkbox"
                            checked={editAllowMultiple}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setEditAllowMultiple(checked);
                              setEditError("");
                              if (checked && Number(editMaxSelections) < 1) setEditMaxSelections("1");
                            }}
                            className="sr-only peer"
                          />
                          <div className="w-11 h-6 bg-gray-200 dark:bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                        </label>
                      </div>

                      {editAllowMultiple && (
                        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-gray-200/70 dark:border-gray-800">
                          <div>
                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Min Votes</label>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              value={editMinSelections}
                              onChange={(e) => { setEditMinSelections(e.target.value); setEditError(""); }}
                              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#131326] text-sm font-bold text-gray-900 dark:text-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Max Votes</label>
                            <input
                              type="number"
                              min={1}
                              step={1}
                              value={editMaxSelections}
                              onChange={(e) => { setEditMaxSelections(e.target.value); setEditError(""); }}
                              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#131326] text-sm font-bold text-gray-900 dark:text-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <EligibilitySelector
                      eligibleLevels={editEligibleLevels}
                      eligibleDepartments={editEligibleDepartments}
                      eligibleConstituencies={editEligibleConstituencies}
                      onChangeLevels={setEditEligibleLevels}
                      onChangeDepartments={setEditEligibleDepartments}
                      onChangeConstituencies={setEditEligibleConstituencies}
                      availableLevels={availableLevels}
                      availableDepartments={availableDepartments}
                      availableConstituencies={availableConstituencies}
                    />
                  </>
                )}

                {editError && (
                  <div className="flex items-center gap-2 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 p-3 rounded-xl text-xs font-semibold">
                    <IconAlertCircle size={14} /> {editError}
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-3 mt-6">
                <button onClick={() => setEditing(null)} className="px-5 py-2.5 rounded-xl text-sm font-bold text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer">
                  Cancel
                </button>
                <button
                  onClick={handleEditSave}
                  disabled={!editTitle.trim() || savingEdit}
                  className="flex items-center gap-2 bg-blue-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  {savingEdit ? <IconLoader2 size={14} className="animate-spin" /> : <IconCircleCheck size={14} />}
                  Save
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ── Candidates Tab ── */
function CandidatesTab({
  electionId,
  positions,
  candidates,
  onRefresh,
}: {
  electionId: string;
  positions: Position[];
  candidates: Candidate[];
  onRefresh: () => void;
}) {
  const [items, setItems] = useState<Candidate[]>(candidates);
  const [search, setSearch] = useState("");
  const [positionFilter, setPositionFilter] = useState("all");
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [positionId, setPositionId] = useState(positions[0]?.id || "");
  const [drafts, setDrafts] = useState<CandidateDraft[]>([
    { id: crypto.randomUUID(), name: "", image_url: "", bio: "" },
  ]);
  const [activeMediaDraftId, setActiveMediaDraftId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setItems(candidates);
  }, [candidates]);

  useEffect(() => {
    if (!positionId && positions[0]?.id) {
      setPositionId(positions[0].id);
    }
  }, [positions, positionId]);

  const resetForm = () => {
    setEditingId(null);
    setPositionId(positions[0]?.id || "");
    setDrafts([{ id: crypto.randomUUID(), name: "", image_url: "", bio: "" }]);
    setActiveMediaDraftId(null);
  };

  const openCreateModal = () => {
    resetForm();
    setShowModal(true);
  };

  const openEditModal = (candidate: Candidate) => {
    setEditingId(candidate.id);
    setPositionId(candidate.position_id);
    setDrafts([
      {
        id: crypto.randomUUID(),
        name: candidate.name,
        image_url: candidate.image_url || "",
        bio: candidate.manifesto || candidate.bio || "",
      },
    ]);
    setShowModal(true);
  };

  const addDraftRow = () => {
    setDrafts((prev) => [...prev, { id: crypto.randomUUID(), name: "", image_url: "", bio: "" }]);
  };

  const removeDraftRow = (draftId: string) => {
    setDrafts((prev) => (prev.length === 1 ? prev : prev.filter((row) => row.id !== draftId)));
  };

  const updateDraft = (draftId: string, patch: Partial<CandidateDraft>) => {
    setDrafts((prev) => prev.map((row) => (row.id === draftId ? { ...row, ...patch } : row)));
  };

  const handleSave = async () => {
    if (!positionId) return;
    setSaving(true);
    const validDrafts = drafts
      .map((row) => ({
        ...row,
        name: row.name.trim(),
        image_url: row.image_url.trim(),
        bio: row.bio.trim(),
      }))
      .filter((row) => row.name);

    if (!editingId) {
      if (validDrafts.length === 0) {
        setSaving(false);
        return;
      }
      const createRequests = validDrafts.map((row) =>
        fetch(`/api/guest/elections/${electionId}/candidates`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...electionAuthHeaders(electionId) },
          body: JSON.stringify({
            position_id: positionId,
            name: row.name,
            image_url: row.image_url || null,
            manifesto: row.bio || null,
          }),
        })
      );
      const results = await Promise.all(createRequests);
      if (!results.every((res) => res.ok)) {
        setSaving(false);
        return;
      }
      const createdItems = await Promise.all(results.map((res) => res.json()));
      setItems((prev) => [...prev, ...createdItems]);
    } else {
      const single = validDrafts[0];
      if (!single) {
        setSaving(false);
        return;
      }
      const prevItems = items;
      const patch = {
        position_id: positionId,
        name: single.name,
        image_url: single.image_url || null,
        manifesto: single.bio || null,
      };
      setItems((prev) => prev.map((cand) => (cand.id === editingId ? { ...cand, ...patch } : cand)));
      const res = await fetch(`/api/guest/elections/${electionId}/candidates`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...electionAuthHeaders(electionId) },
        body: JSON.stringify({ candidate_id: editingId, ...patch }),
      });
      if (!res.ok) {
        setItems(prevItems);
        setSaving(false);
        return;
      }
    }
    setSaving(false);
    setShowModal(false);
    resetForm();
    onRefresh();
  };

  const handleDelete = async (candidateId: string) => {
    if (!(await showConfirm("Remove this candidate?"))) return;
    const prevItems = items;
    setItems((prev) => prev.filter((cand) => cand.id !== candidateId));
    const res = await fetch(`/api/guest/elections/${electionId}/candidates?candidate_id=${candidateId}`, {
      method: "DELETE",
      headers: electionAuthHeaders(electionId),
    });
    if (!res.ok) {
      setItems(prevItems);
      return;
    }
    onRefresh();
  };

  // Group candidates by position
  const normalizedSearch = search.trim().toLowerCase();
  const grouped = positions
    .filter((pos) => positionFilter === "all" || pos.id === positionFilter)
    .map((pos) => ({
    position: pos,
    candidates: items.filter((c) => {
      if (c.position_id !== pos.id) return false;
      if (!normalizedSearch) return true;
      return c.name.toLowerCase().includes(normalizedSearch) || (c.manifesto || c.bio || "").toLowerCase().includes(normalizedSearch);
    }),
  }));

  const selectedPositionCandidates = useMemo(
    () => items.filter((cand) => cand.position_id === positionId),
    [items, positionId]
  );

  return (
    <div className="space-y-6">
      {/* Add form */}
      <div className="bg-white dark:bg-[#131326] p-4 sm:p-6 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-widest">Candidates</h3>
            <p className="text-xs text-gray-400 font-medium mt-1">Add and manage candidates per position.</p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <CustomDropdown
              value={positionFilter}
              onChange={(val) => setPositionFilter(String(val))}
              options={[
                { value: "all", label: "All Positions" },
                ...positions.map((p) => ({ value: p.id, label: p.title })),
              ]}
              className="w-full sm:w-44"
              buttonClassName="rounded-xl py-2.5 px-3 text-xs bg-gray-50 dark:bg-[#1a1a32]"
            />
            <div className="relative flex-1 sm:flex-initial">
              <IconSearch size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search candidates"
                className="w-full sm:w-48 pl-8 pr-3 py-2.5 rounded-xl border border-gray-200 dark:border-transparent bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-xs font-medium focus:border-blue-500 outline-none"
              />
            </div>
            <button
              onClick={openCreateModal}
              disabled={positions.length === 0}
              className="w-full sm:w-auto flex items-center justify-center gap-2 bg-blue-600 text-white px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-widest hover:bg-blue-700 disabled:opacity-50 shrink-0 cursor-pointer"
            >
              <IconUserPlus size={14} /> Add Candidate
            </button>
          </div>
        </div>
        {positions.length === 0 ? (
          <div className="flex items-center gap-2 text-amber-600 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-300 p-4 rounded-xl text-sm font-medium mt-4">
            <IconAlertCircle size={16} />
            Add positions first before adding candidates.
          </div>
        ) : null}
      </div>

      {/* Candidates grouped by position */}
      {grouped.map(({ position, candidates: posCandidates }) => (
        <div key={position.id} className="bg-white dark:bg-[#131326] p-4 sm:p-6 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-gray-50 dark:border-transparent shadow-sm">
          <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-widest mb-4 flex items-center gap-2">
            <IconBriefcase size={14} className="text-blue-500" />
            {position.title}
            <span className="text-[10px] font-bold text-gray-400 bg-gray-100 dark:bg-[#1a1a32] px-2 py-0.5 rounded-full ml-1">
              {posCandidates.length}
            </span>
          </h3>
          {posCandidates.length === 0 ? (
            <p className="text-sm text-gray-300 dark:text-gray-600 font-medium py-4">No candidates for this position yet.</p>
          ) : (
            <div className="space-y-2">
              {posCandidates.map((c) => (
                <div key={c.id} className="flex items-center justify-between p-3 sm:p-4 rounded-xl sm:rounded-2xl hover:bg-gray-50 dark:hover:bg-white/5 transition-colors">
                  <div className="flex items-center gap-3 min-w-0">
                    {c.image_url ? (
                      <img src={c.image_url} alt={c.name} className="w-10 h-10 rounded-xl object-cover border border-gray-100 dark:border-transparent shrink-0" />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center text-blue-600 dark:text-blue-400 font-black text-sm shrink-0">
                        {c.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-gray-900 dark:text-white truncate">{c.name}</p>
                      <p className="text-[11px] font-medium text-gray-400 truncate" title={c.manifesto || c.bio || undefined}>{c.manifesto || c.bio || "No bio yet"}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openEditModal(c)}
                      className="p-2 rounded-lg text-gray-300 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-all cursor-pointer"
                      title="Edit candidate"
                    >
                      <IconPencil size={14} />
                    </button>
                    <button
                      onClick={() => handleDelete(c.id)}
                      className="p-2 rounded-lg text-gray-300 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-all cursor-pointer"
                      title="Delete candidate"
                    >
                      <IconTrash size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}

      {positions.length === 0 && (
        <div className="text-center py-16 bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border-2 border-dashed border-gray-100 dark:border-gray-800">
          <IconCrown size={32} className="mx-auto text-gray-200 dark:text-gray-700 mb-3" />
          <p className="text-gray-400 font-bold text-sm">Add positions first to manage candidates.</p>
        </div>
      )}

      <AnimatePresence>
        {showModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/40 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2.5rem] p-5 sm:p-8 w-full max-w-2xl shadow-2xl max-h-[90vh] overflow-y-auto border border-gray-100 dark:border-transparent"
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-black text-gray-900 dark:text-white">{editingId ? "Edit Candidate" : "Add Candidate"}</h3>
                <button
                  onClick={() => {
                    setShowModal(false);
                    resetForm();
                  }}
                  className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
                >
                  <IconX size={20} />
                </button>
              </div>

              <div className="space-y-5">
                <div>
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1">Election Position *</label>
                  <CustomDropdown
                    value={positionId}
                    onChange={(val) => setPositionId(String(val))}
                    options={positions.map((p) => ({ value: p.id, label: p.title }))}
                    buttonClassName="rounded-xl py-3 bg-gray-50 dark:bg-[#1a1a32]"
                  />
                </div>

                {!editingId && (
                  <div className="bg-gray-50 dark:bg-[#1a1a32] border border-gray-100 dark:border-transparent rounded-xl p-4">
                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2">Existing Candidates in This Position</p>
                    {selectedPositionCandidates.length === 0 ? (
                      <p className="text-xs text-gray-400 font-medium">No candidates added for this position yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {selectedPositionCandidates.map((cand) => (
                          <div key={`existing-${cand.id}`} className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300 font-medium">
                            <span className="w-2 h-2 rounded-full bg-blue-500" />
                            {cand.name}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-4">
                  {drafts.map((draft, idx) => (
                    <div key={draft.id} className="border border-gray-100 rounded-2xl p-4 space-y-4">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-black text-gray-500 uppercase tracking-widest">
                          {editingId ? "Candidate Details" : `Candidate ${idx + 1}`}
                        </p>
                        {!editingId && (
                          <button
                            type="button"
                            onClick={() => removeDraftRow(draft.id)}
                            className="text-[11px] font-bold text-red-400 hover:text-red-600"
                          >
                            Remove
                          </button>
                        )}
                      </div>

                      <div>
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Name of Candidate *</label>
                        <input
                          type="text"
                          value={draft.name}
                          onChange={(e) => updateDraft(draft.id, { name: e.target.value })}
                          placeholder="Enter candidate name"
                          className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Image</label>
                        {draft.image_url ? (
                          <div className="relative group w-full h-36 rounded-2xl overflow-hidden border border-gray-100 mb-3">
                            <img src={draft.image_url} alt="Candidate preview" className="w-full h-full object-cover" />
                            <button
                              onClick={() => updateDraft(draft.id, { image_url: "" })}
                              className="absolute top-2 right-2 bg-white/90 dark:bg-gray-800/90 rounded-full p-1.5 opacity-0 group-hover:opacity-100 transition-opacity shadow"
                            >
                              <IconX size={14} className="text-red-500" />
                            </button>
                          </div>
                        ) : null}
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveMediaDraftId(draft.id);
                              setShowMediaPicker(true);
                            }}
                            className="flex-1 flex items-center justify-center gap-2 bg-blue-50 border border-blue-100 rounded-xl px-4 py-3 text-xs font-black uppercase tracking-widest text-blue-600 hover:bg-blue-100 transition-colors"
                          >
                            <IconPhoto size={14} />
                            Pick from Library
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const url = prompt("Paste image URL");
                              if (url) updateDraft(draft.id, { image_url: url });
                            }}
                            className="flex-1 flex items-center justify-center gap-2 bg-gray-50 border border-gray-100 rounded-xl px-4 py-3 text-xs font-black uppercase tracking-widest text-gray-500 hover:bg-gray-100 transition-colors"
                          >
                            <IconUpload size={14} />
                            Paste URL
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Bio</label>
                        <textarea
                          value={draft.bio}
                          onChange={(e) => updateDraft(draft.id, { bio: e.target.value })}
                          rows={4}
                          placeholder="Candidate bio or manifesto..."
                          className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none resize-none"
                        />
                      </div>
                    </div>
                  ))}

                  {!editingId && (
                    <button
                      type="button"
                      onClick={addDraftRow}
                      className="w-full border border-dashed border-blue-200 bg-blue-50/60 text-blue-700 rounded-xl py-2.5 text-xs font-black uppercase tracking-widest hover:bg-blue-50 transition-colors"
                    >
                      + Add Another Candidate Row
                    </button>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-3 mt-6">
                <button
                  onClick={() => {
                    setShowModal(false);
                    resetForm();
                  }}
                  className="px-5 py-2.5 rounded-xl text-sm font-bold text-gray-500 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSave}
                  disabled={
                    !positionId ||
                    drafts.every((row) => !row.name.trim()) ||
                    saving
                  }
                  className="flex items-center gap-2 bg-blue-600 text-white px-6 py-2.5 rounded-xl font-bold text-sm hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving ? <IconLoader2 size={14} className="animate-spin" /> : <IconCircleCheck size={14} />}
                  {editingId ? "Save Changes" : "Add Candidates"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <MediaPickerModal apiEndpoint="/api/guest/media"
        isOpen={showMediaPicker}
        onClose={() => setShowMediaPicker(false)}
        onSelect={(file: MediaFile) => {
          if (activeMediaDraftId) {
            updateDraft(activeMediaDraftId, { image_url: file.url });
          }
          setShowMediaPicker(false);
          setActiveMediaDraftId(null);
        }}
      />
    </div>
  );
}

/* ── Voters Tab ── */
function VotersTab({
  electionId,
  electionTitle,
  startTime,
  endTime,
  requireAccreditation,
  voters,
  ballotsCounted,
  onRefresh,
}: {
  electionId: string;
  electionTitle: string;
  startTime?: string | null;
  endTime?: string | null;
  requireAccreditation: boolean;
  voters: Voter[];
  ballotsCounted?: number;
  onRefresh: () => void;
}) {
  const [showPicker, setShowPicker] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [showEmailEditor, setShowEmailEditor] = useState(false);
  const [showVotingLinkModal, setShowVotingLinkModal] = useState(false);
  const [newVoter, setNewVoter] = useState({ name: "", matric_number: "", email: "", level: "", department: "", constituency: "" });
  const [accreditOnAdd, setAccreditOnAdd] = useState(false);
  const [addingVoter, setAddingVoter] = useState(false);
  const [addVoterError, setAddVoterError] = useState("");
  const [editingVoterId, setEditingVoterId] = useState<string | null>(null);
  const [editVoterForm, setEditVoterForm] = useState({ name: "", matric_number: "", email: "", level: "", department: "", constituency: "" });
  const [savingVoterEdit, setSavingVoterEdit] = useState(false);
  const [editVoterError, setEditVoterError] = useState("");
  const [search, setSearch] = useState("");
  const [votedFilter, setVotedFilter] = useState<"all" | "voted" | "not_voted" | "accredited" | "pending_accreditation">("all");
  const [votedSortMode, setVotedSortMode] = useState<VotedSortMode>("voted_desc");
  const [assigningAll, setAssigningAll] = useState(false);
  const [uploadingExcel, setUploadingExcel] = useState(false);
  const [sendingAccreditation, setSendingAccreditation] = useState(false);
  const [sendingVotingLinks, setSendingVotingLinks] = useState(false);
  const [togglingAccredId, setTogglingAccredId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [copiedCheckerLink, setCopiedCheckerLink] = useState(false);

  const assignedVoterIds = useMemo(() => new Set(voters.map((v) => v.voter_id)), [voters]);

  const accreditedCount = useMemo(() => voters.filter((v) => v.is_accredited).length, [voters]);
  const pendingAccredCount = voters.length - accreditedCount;

  const siteBaseUrl =
    typeof window !== "undefined"
      ? process.env.NEXT_PUBLIC_SITE_URL || "https://speui.org"
      : "https://speui.org";

  const checkerUrl = `${siteBaseUrl.replace(/\/+$/, "")}/programs/guest-electoral-session/${electionId}/check`;

  const handleCopyCheckerLink = async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(checkerUrl);
      } else {
        const ta = document.createElement("textarea");
        ta.value = checkerUrl;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopiedCheckerLink(true);
      setTimeout(() => setCopiedCheckerLink(false), 2000);
    } catch {
      await showAlert(`Copy this link manually: ${checkerUrl}`);
    }
  };

  const electionRecipients: Recipient[] = useMemo(
    () =>
      voters
        .filter((v) => v.email || (v as any).guest_voters?.email)
        .map((v) => {
          const email = v.email || (v as any).guest_voters?.email || "";
          const name = v.name || (v as any).guest_voters?.name || "";
          const level = v.level || (v as any).guest_voters?.level || null;
          const dept = v.department || (v as any).guest_voters?.department || null;
          const constituency = v.constituency || (v as any).guest_voters?.constituency || null;
          return {
            id: v.voter_id,
            email,
            label: name,
            sublabel:
              [
                level ? `${level} Level` : null,
                dept,
                constituency ? `Constituency ${constituency}` : null,
              ]
                .filter(Boolean)
                .join(", ") || undefined,
            badge: requireAccreditation
              ? v.is_accredited
                ? "Accredited"
                : "Pending"
              : v.has_voted
                ? "Voted"
                : level || undefined,
            badgeColor: requireAccreditation
              ? v.is_accredited
                ? ("green" as const)
                : ("amber" as const)
              : v.has_voted
                ? ("green" as const)
                : ("blue" as const),
            accreditation_url: v.accreditation_token
              ? `${siteBaseUrl.replace(/\/+$/, "")}/programs/guest-electoral-session/${electionId}/accredit?token=${encodeURIComponent(v.accreditation_token)}`
              : undefined,
          };
        }),
    [voters, requireAccreditation, electionId, siteBaseUrl]
  );

  const handleAssign = async (voterIds: string[]) => {
    await fetch(`/api/guest/elections/${electionId}/voters`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...electionAuthHeaders(electionId) },
      body: JSON.stringify({ voter_ids: voterIds }),
    });
    setShowPicker(false);
    onRefresh();
  };

  const handleAddSingleVoter = async () => {
    if (!newVoter.name.trim() || !newVoter.email.trim()) return;
    setAddVoterError("");
    setAddingVoter(true);
    try {
      const res = await fetch(`/api/guest/elections/${electionId}/voters`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...electionAuthHeaders(electionId) },
        body: JSON.stringify({
          voter: {
            name: newVoter.name.trim(),
            matric_number: newVoter.matric_number.trim() || null,
            email: newVoter.email.trim(),
            level: newVoter.level.trim() || null,
            department: newVoter.department.trim() || null,
            constituency: newVoter.constituency.trim() || null,
          },
          is_accredited: requireAccreditation ? accreditOnAdd : false,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const wasAccredited = requireAccreditation && accreditOnAdd;
        setNewVoter({ name: "", matric_number: "", email: "", level: "", department: "", constituency: "" });
        setAccreditOnAdd(false);
        setShowAddForm(false);
        setActionMessage(
          wasAccredited
            ? "Voter added, assigned, and marked accredited immediately."
            : "Voter added and assigned to this election."
        );
        onRefresh();
      } else {
        setAddVoterError(data.error || "Failed to add voter");
      }
    } catch {
      setAddVoterError("Network error while adding voter");
    } finally {
      setAddingVoter(false);
    }
  };

  const startEditVoter = (voter: Voter) => {
    setEditingVoterId(voter.voter_id);
    setEditVoterForm({
      name: voter.name || (voter as any).guest_voters?.name || "",
      matric_number: voter.matric_number || (voter as any).guest_voters?.matric_number || "",
      email: voter.email || (voter as any).guest_voters?.email || "",
      level: voter.level || (voter as any).guest_voters?.level || "",
      department: voter.department || (voter as any).guest_voters?.department || "",
      constituency: voter.constituency || (voter as any).guest_voters?.constituency || "",
    });
    setEditVoterError("");
  };

  const handleSaveVoterEdit = async () => {
    if (!editingVoterId || !editVoterForm.name.trim() || !editVoterForm.email.trim()) {
      setEditVoterError("Name and email are required.");
      return;
    }
    setSavingVoterEdit(true);
    setEditVoterError("");
    try {
      const res = await fetch(`/api/guest/elections/${electionId}/voters`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...electionAuthHeaders(electionId) },
        body: JSON.stringify({
          voter: {
            id: editingVoterId,
            name: editVoterForm.name.trim(),
            matric_number: editVoterForm.matric_number.trim() || null,
            email: editVoterForm.email.trim(),
            level: editVoterForm.level.trim() || null,
            department: editVoterForm.department.trim() || null,
            constituency: editVoterForm.constituency.trim() || null,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditVoterError(data.error || "Failed to update voter");
      } else {
        setEditingVoterId(null);
        setEditVoterError("");
        setActionMessage("Voter details updated.");
        onRefresh();
      }
    } catch {
      setEditVoterError("Network error while updating voter");
    } finally {
      setSavingVoterEdit(false);
    }
  };

  const handleAssignAll = async () => {
    if (!(await showConfirm("Assign all voters currently in the global pool to this election?"))) return;
    setAssigningAll(true);
    setActionMessage(null);
    try {
      const res = await fetch(`/api/guest/elections/${electionId}/voters`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...electionAuthHeaders(electionId) },
        body: JSON.stringify({ assign_all: true }),
      });
      const data = await res.json();
      if (res.ok) {
        setActionMessage(`Successfully assigned ${data.assigned} voters to this election.`);
        onRefresh();
      } else {
        await showAlert(data.error || "Failed to assign all voters");
      }
    } catch {
      await showAlert("Failed to assign all voters");
    } finally {
      setAssigningAll(false);
    }
  };

  const handleUploadExcel = async (file: File) => {
    setUploadingExcel(true);
    setActionMessage(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/guest/elections/${electionId}/voters`, {
        method: "POST",
        headers: electionAuthHeaders(electionId),
        body: formData,
      });
      const data = await res.json();
      if (res.ok) {
        setActionMessage(`Imported ${data.imported} voters and assigned ${data.assigned} to this election.`);
        onRefresh();
      } else {
        await showAlert(data.error || "Failed to upload voters");
      }
    } catch {
      await showAlert("Failed to upload voters");
    } finally {
      setUploadingExcel(false);
    }
  };

  const handleSendAccreditationEmails = async (specificVoterIds?: string[]) => {
    const count = specificVoterIds ? specificVoterIds.length : pendingAccredCount;
    if (count <= 0) {
      await showAlert("All assigned voters are already accredited.");
      return;
    }
    const confirmMsg = specificVoterIds
      ? "Send a one-click accreditation link email to this voter?"
      : `Send personalized accreditation link emails to ${count} unaccredited voter${count !== 1 ? "s" : ""}?`;
    if (!(await showConfirm(confirmMsg))) return;

    setSendingAccreditation(true);
    setActionMessage(null);
    try {
      const res = await fetch(`/api/guest/elections/${electionId}/accreditation-emails`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...electionAuthHeaders(electionId) },
        body: JSON.stringify(
          specificVoterIds ? { voter_ids: specificVoterIds } : { mode: "unaccredited" }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setActionMessage(`Queued ${data.queued} accreditation email${data.queued !== 1 ? "s" : ""} for delivery.`);
        void (async () => {
          for (let i = 0; i < 60; i++) {
            const p = await fetch("/api/guest/email-queue/process?limit=30", { method: "POST" }).catch(() => null);
            if (!p || !p.ok) break;
            const pd = await p.json().catch(() => ({}));
            if ((pd.remaining ?? 0) <= 0 || ((pd.sent || 0) + (pd.failed || 0)) === 0) break;
          }
        })();
      } else {
        await showAlert(data.error || "Failed to send accreditation emails");
      }
    } catch {
      await showAlert("Network error while sending accreditation emails");
    } finally {
      setSendingAccreditation(false);
    }
  };

  const notVotedWithEmailCount = useMemo(
    () =>
      voters.filter((v) => {
        const email = v.email || (v as any).guest_voters?.email || "";
        return !v.has_voted && Boolean(email && email.trim());
      }).length,
    [voters]
  );

  const handleSendVotingLinkEmails = async (payload: {
    mode: "not_voted" | "all";
    subject: string;
    message: string;
    voting_url: string;
  }) => {
    setSendingVotingLinks(true);
    setActionMessage(null);
    try {
      const res = await fetch(`/api/guest/elections/${electionId}/voting-link-emails`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...electionAuthHeaders(electionId) },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setShowVotingLinkModal(false);
        setActionMessage(`Queued ${data.queued} voting link email${data.queued !== 1 ? "s" : ""} for delivery.`);
        void (async () => {
          for (let i = 0; i < 60; i++) {
            const p = await fetch("/api/guest/email-queue/process?limit=30", { method: "POST" }).catch(() => null);
            if (!p || !p.ok) break;
            const pd = await p.json().catch(() => ({}));
            if ((pd.remaining ?? 0) <= 0 || ((pd.sent || 0) + (pd.failed || 0)) === 0) break;
          }
        })();
      } else {
        await showAlert(data.error || "Failed to send voting link emails");
      }
    } catch {
      await showAlert("Network error while sending voting link emails");
    } finally {
      setSendingVotingLinks(false);
    }
  };

  const handleToggleVoterAccreditation = async (voter: Voter) => {
    setTogglingAccredId(voter.voter_id);
    try {
      const res = await fetch(`/api/guest/elections/${electionId}/voters`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...electionAuthHeaders(electionId) },
        body: JSON.stringify({ voter_id: voter.voter_id, is_accredited: !voter.is_accredited }),
      });
      if (res.ok) {
        onRefresh();
      } else {
        const d = await res.json().catch(() => ({}));
        await showAlert(d.error || "Failed to update accreditation status");
      }
    } catch {
      await showAlert("Failed to update accreditation status");
    } finally {
      setTogglingAccredId(null);
    }
  };

  const handleUnassign = async (voterId: string) => {
    await fetch(`/api/guest/elections/${electionId}/voters?voter_id=${voterId}`, {
      method: "DELETE",
      headers: electionAuthHeaders(electionId),
    });
    onRefresh();
  };

  const handleClearAll = async () => {
    if (!(await showConfirm(`Unassign all ${voters.length} voters from this election?`))) return;
    await fetch(`/api/guest/elections/${electionId}/voters?clear=true`, {
      method: "DELETE",
      headers: electionAuthHeaders(electionId),
    });
    onRefresh();
  };

  const rollVotedCount = voters.filter((v) => v.has_voted).length;
  const rollNotVotedCount = voters.length - rollVotedCount;

  const filtered = useMemo(() => {
    let result = voters;
    if (votedFilter === "voted") {
      result = result.filter((v) => v.has_voted);
    } else if (votedFilter === "not_voted") {
      result = result.filter((v) => !v.has_voted);
    } else if (votedFilter === "accredited") {
      result = result.filter((v) => Boolean(v.is_accredited));
    } else if (votedFilter === "pending_accreditation") {
      result = result.filter((v) => !v.is_accredited);
    }

    if (search) {
      result = result.filter((v) =>
        matchesVoterRollSearch(
          {
            name: v.name || (v as any).guest_voters?.name || "",
            matric_number: v.matric_number || (v as any).guest_voters?.matric_number || "",
            email: v.email || (v as any).guest_voters?.email || "",
            constituency: v.constituency || (v as any).guest_voters?.constituency || "",
            has_voted: v.has_voted,
            voted_at: v.voted_at,
            vote_serial: v.vote_serial,
          },
          search
        )
      );
    }

    return sortVotersRoll(result, votedSortMode);
  }, [voters, votedFilter, search, votedSortMode]);

  const aggregateVoted =
    typeof ballotsCounted === "number" && Number.isFinite(ballotsCounted) ? ballotsCounted : rollVotedCount;
  const turnoutRatio =
    voters.length > 0 ? Math.min(Math.max(aggregateVoted / voters.length, 0), 1) : 0;
  const accredRatio =
    voters.length > 0 ? Math.min(Math.max(accreditedCount / voters.length, 0), 1) : 0;

  if (showEmailEditor) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setShowEmailEditor(false)}
          className="flex items-center gap-2 text-gray-500 hover:text-gray-700 dark:text-gray-300 font-bold text-sm transition-colors cursor-pointer"
        >
          <IconArrowLeft size={16} /> Back to {electionTitle} Voters
        </button>
        <EmailCampaignEditor
          title={`Email Voters: ${electionTitle}`}
          subtitle={
            requireAccreditation
              ? "Send a custom email strictly to voters assigned to this guest election. You can use {{VOTER_NAME}} and {{ACCREDITATION_URL}} placeholders."
              : "Send an email strictly to voters assigned to this guest election. You can use {{VOTER_NAME}} to personalize."
          }
          source={`guest-election-voters:${electionId}`}
          recipients={electionRecipients}
          loadingRecipients={false}
          recipientCountLabel={`${electionRecipients.length} voter${electionRecipients.length !== 1 ? "s" : ""} assigned to ${electionTitle}`}
          includeUnsubscribe={false}
          sendEndpoint="/api/guest/email-queue/send"
          mediaEndpoint="/api/guest/media"
          onSendComplete={() => setShowEmailEditor(false)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Actions bar */}
      <div className="bg-white dark:bg-[#131326] p-4 sm:p-6 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-widest mb-1">Assigned Voters</h3>
              <p className="text-xs text-gray-400 font-medium">
                Add voters directly, upload an Excel roster, pick from the global pool, or email voters registered specifically for this election.
                {voters.length > 0 && ` ${aggregateVoted} of ${voters.length} have voted.`}
              </p>
              {actionMessage && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400 font-bold mt-1">
                  {actionMessage}
                </p>
              )}
            </div>
            {voters.length > 0 && (
              <button
                onClick={handleClearAll}
                className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-red-400 hover:text-red-600 transition-colors px-2 py-1 shrink-0 cursor-pointer"
              >
                <IconTrash size={14} /> Clear All
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setShowEmailEditor(true)}
              disabled={electionRecipients.length === 0}
              className="flex-1 sm:flex-initial flex items-center justify-center gap-2 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 px-4 sm:px-5 py-2.5 sm:py-3 rounded-xl font-bold text-xs sm:text-sm hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors shrink-0 disabled:opacity-40 cursor-pointer"
            >
              <IconMail size={16} /> Send Email
            </button>
            <button
              type="button"
              onClick={() => setShowVotingLinkModal(true)}
              disabled={sendingVotingLinks || electionRecipients.length === 0}
              className="flex-1 sm:flex-initial flex items-center justify-center gap-2 bg-sky-600 text-white px-4 sm:px-5 py-2.5 sm:py-3 rounded-xl font-bold text-xs sm:text-sm hover:bg-sky-700 transition-colors shadow-lg shadow-sky-200/50 dark:shadow-none shrink-0 disabled:opacity-40 cursor-pointer"
            >
              {sendingVotingLinks ? <IconLoader2 size={16} className="animate-spin" /> : <IconSend size={16} />}
              Send Voting Links ({notVotedWithEmailCount > 0 ? notVotedWithEmailCount : electionRecipients.length})
            </button>
            <button
              type="button"
              onClick={() => { setShowAddForm((prev) => !prev); setAddVoterError(""); }}
              className="flex-1 sm:flex-initial flex items-center justify-center gap-2 bg-blue-600 text-white px-4 sm:px-5 py-2.5 sm:py-3 rounded-xl font-bold text-xs sm:text-sm hover:bg-blue-700 transition-colors shadow-lg shadow-blue-200 dark:shadow-none shrink-0 cursor-pointer"
            >
              <IconPlus size={16} /> Add Voter
            </button>
            <label className="flex-1 sm:flex-initial flex items-center justify-center gap-2 cursor-pointer bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300 px-4 sm:px-5 py-2.5 sm:py-3 rounded-xl font-bold text-xs sm:text-sm hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors shrink-0">
              <IconUpload size={16} />
              {uploadingExcel ? "Uploading..." : "Upload Excel"}
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                disabled={uploadingExcel}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUploadExcel(file);
                  e.target.value = "";
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => setShowPicker(true)}
              className="flex-1 sm:flex-initial flex items-center justify-center gap-2 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300 px-4 sm:px-5 py-2.5 sm:py-3 rounded-xl font-bold text-xs sm:text-sm hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors shrink-0 cursor-pointer"
            >
              <IconUserPlus size={16} /> Select From Pool
            </button>
            <button
              type="button"
              onClick={handleAssignAll}
              disabled={assigningAll}
              className="flex-1 sm:flex-initial flex items-center justify-center gap-2 bg-gray-100 dark:bg-[#1a1a32] text-gray-700 dark:text-gray-200 px-4 sm:px-5 py-2.5 sm:py-3 rounded-xl font-bold text-xs sm:text-sm hover:bg-gray-200 dark:hover:bg-gray-800 transition-colors shrink-0 disabled:opacity-50 cursor-pointer"
            >
              {assigningAll ? <IconLoader2 size={16} className="animate-spin" /> : <IconUsers size={16} />}
              Assign All from Pool
            </button>
            {requireAccreditation && voters.length > 0 && (
              <button
                type="button"
                onClick={() => handleSendAccreditationEmails()}
                disabled={sendingAccreditation || pendingAccredCount === 0}
                className="flex-1 sm:flex-initial flex items-center justify-center gap-2 bg-teal-600 text-white px-4 sm:px-5 py-2.5 sm:py-3 rounded-xl font-bold text-xs sm:text-sm hover:bg-teal-700 transition-colors shadow-lg shadow-teal-200/50 dark:shadow-none shrink-0 disabled:opacity-50 cursor-pointer"
              >
                {sendingAccreditation ? <IconLoader2 size={16} className="animate-spin" /> : <IconCircleCheck size={16} />}
                Send Accreditation Links ({pendingAccredCount})
              </button>
            )}
          </div>

          <p className="text-[11px] text-gray-400">
            Excel columns: <span className="font-semibold">name, email</span> (required); <span className="font-semibold">matric, level, department, constituency</span> (optional).
          </p>

          <div className="bg-gray-50 dark:bg-[#1a1a32] border border-gray-100 dark:border-transparent rounded-2xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[11px] font-black text-gray-900 dark:text-white uppercase tracking-widest">
                <IconLink size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />
                <span>Accreditation Checker Link</span>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Share this link with voters so they can verify if they are accredited for this election before voting.
              </p>
              <div className="mt-2 text-xs font-mono text-gray-600 dark:text-gray-300 bg-white dark:bg-[#131326] border border-gray-200 dark:border-gray-800/80 rounded-xl px-3 py-2 truncate select-all">
                {checkerUrl}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyCheckerLink}
                className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 bg-blue-600 text-white px-4 py-2.5 rounded-xl font-bold text-xs hover:bg-blue-700 transition-colors cursor-pointer shrink-0"
              >
                {copiedCheckerLink ? <IconCheck size={15} /> : <IconCopy size={15} />}
                {copiedCheckerLink ? "Copied" : "Copy Link"}
              </button>
              <a
                href={checkerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 bg-white dark:bg-[#131326] border border-gray-200 dark:border-gray-800/80 text-gray-700 dark:text-gray-200 px-4 py-2.5 rounded-xl font-bold text-xs hover:bg-gray-100 dark:hover:bg-gray-800/70 transition-colors shrink-0"
              >
                <IconExternalLink size={15} />
                Open
              </a>
            </div>
          </div>
        </div>

        {/* Inline Add Voter Form (Election-Scoped) */}
        <AnimatePresence>
          {showAddForm && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="mt-5 pt-5 border-t border-gray-100 dark:border-gray-800/60 space-y-4">
                <h4 className="text-xs font-black text-gray-900 dark:text-white uppercase tracking-widest flex items-center gap-2">
                  <IconUserPlus size={14} className="text-blue-500" /> Add Voter Directly to This Election
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Name *</label>
                    <input
                      type="text"
                      value={newVoter.name}
                      onChange={(e) => setNewVoter({ ...newVoter, name: e.target.value })}
                      placeholder="Full name"
                      className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:ring-1 focus:ring-blue-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Email *</label>
                    <input
                      type="email"
                      value={newVoter.email}
                      onChange={(e) => setNewVoter({ ...newVoter, email: e.target.value })}
                      placeholder="student@example.com"
                      className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:ring-1 focus:ring-blue-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Matric Number (Optional)</label>
                    <input
                      type="text"
                      value={newVoter.matric_number}
                      onChange={(e) => setNewVoter({ ...newVoter, matric_number: e.target.value })}
                      placeholder="e.g. 220123"
                      className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:ring-1 focus:ring-blue-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Level</label>
                    <input
                      type="text"
                      value={newVoter.level}
                      onChange={(e) => setNewVoter({ ...newVoter, level: e.target.value })}
                      placeholder="e.g. 300"
                      className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:ring-1 focus:ring-blue-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Department</label>
                    <input
                      type="text"
                      value={newVoter.department}
                      onChange={(e) => setNewVoter({ ...newVoter, department: e.target.value })}
                      placeholder="Optional"
                      className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:ring-1 focus:ring-blue-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Constituency</label>
                    <input
                      type="text"
                      value={newVoter.constituency}
                      onChange={(e) => setNewVoter({ ...newVoter, constituency: e.target.value })}
                      placeholder="e.g. A1, B2"
                      className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:ring-1 focus:ring-blue-500 outline-none"
                    />
                  </div>
                </div>
                {requireAccreditation && (
                  <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/40 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={accreditOnAdd}
                      onChange={(e) => setAccreditOnAdd(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                    />
                    <span className="text-xs leading-snug">
                      <span className="font-bold text-emerald-800 dark:text-emerald-300 block">
                        Mark as accredited immediately
                      </span>
                      <span className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80">
                        Skip the email accreditation link so this voter can log in and vote right away (ideal for election day additions).
                      </span>
                    </span>
                  </label>
                )}
                {addVoterError && (
                  <div className="flex items-center gap-2 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 p-3 rounded-xl text-xs font-semibold">
                    <IconAlertCircle size={14} /> {addVoterError}
                  </div>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => { setShowAddForm(false); setAddVoterError(""); setAccreditOnAdd(false); }}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleAddSingleVoter}
                    disabled={!newVoter.name.trim() || !newVoter.email.trim() || addingVoter}
                    className="flex items-center gap-1.5 bg-blue-600 text-white px-5 py-2 rounded-xl text-xs font-bold hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                  >
                    {addingVoter ? <IconLoader2 size={14} className="animate-spin" /> : <IconPlus size={14} />}
                    Add &amp; Assign Voter
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Progress bars */}
        {voters.length > 0 && (
          <div className={`mt-4 grid grid-cols-1 ${requireAccreditation ? "sm:grid-cols-2 gap-4" : ""}`}>
            {requireAccreditation && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-black text-teal-600 dark:text-teal-400 uppercase tracking-widest">Accreditation Progress</span>
                  <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
                    {accreditedCount}/{voters.length} ({Math.round(accredRatio * 100)}%)
                  </span>
                </div>
                <div className="w-full h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-teal-500 rounded-full transition-all duration-500"
                    style={{ width: `${accredRatio * 100}%` }}
                  />
                </div>
              </div>
            )}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Voting Progress</span>
                <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
                  {aggregateVoted}/{voters.length} ({Math.round(turnoutRatio * 100)}%)
                </span>
              </div>
              <div className="w-full h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-500 rounded-full transition-all duration-500"
                  style={{ width: `${turnoutRatio * 100}%` }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Voter list */}
      <div className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border border-gray-50 dark:border-transparent shadow-sm overflow-hidden">
        <div className="p-4 sm:p-6 pb-0">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-widest">
              Voter Roll
              <span className="text-gray-400 font-bold ml-2">({voters.length})</span>
            </h3>
          </div>
          {voters.length > 0 && (
            <div className="space-y-3 mb-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVotedFilter("all")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    votedFilter === "all"
                      ? "bg-blue-600 text-white shadow-sm shadow-blue-200 dark:shadow-none"
                      : "bg-gray-100 dark:bg-[#1a1a32] text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-800"
                  }`}
                >
                  All ({voters.length})
                </button>
                {requireAccreditation && (
                  <>
                    <button
                      type="button"
                      onClick={() => setVotedFilter("accredited")}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        votedFilter === "accredited"
                          ? "bg-teal-600 text-white shadow-sm"
                          : "bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 hover:bg-teal-100"
                      }`}
                    >
                      Accredited ({accreditedCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setVotedFilter("pending_accreditation")}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        votedFilter === "pending_accreditation"
                          ? "bg-amber-600 text-white shadow-sm"
                          : "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100"
                      }`}
                    >
                      Pending ({pendingAccredCount})
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setVotedFilter("voted")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    votedFilter === "voted"
                      ? "bg-emerald-600 text-white shadow-sm shadow-emerald-200 dark:shadow-none"
                      : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100"
                  }`}
                >
                  Voted ({rollVotedCount})
                </button>
                <button
                  type="button"
                  onClick={() => setVotedFilter("not_voted")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    votedFilter === "not_voted"
                      ? "bg-gray-800 dark:bg-gray-700 text-white shadow-sm shadow-gray-400 dark:shadow-none"
                      : "bg-gray-100 dark:bg-[#1a1a32] text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-800"
                  }`}
                >
                  Not Voted ({rollNotVotedCount})
                </button>
                <button
                  type="button"
                  onClick={() => setVotedSortMode((prev) => NEXT_VOTED_SORT_MODE[prev])}
                  className={`ml-auto px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    votedSortMode !== "default"
                      ? "border-blue-200 dark:border-transparent bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                      : "border-gray-200 dark:border-transparent bg-transparent text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                  }`}
                >
                  {VOTED_SORT_LABELS[votedSortMode]}
                </button>
              </div>

              <div className="relative">
                <IconSearch size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-300 dark:text-gray-600" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name, matric, email, constituency, or #serial..."
                  className="w-full pl-11 pr-10 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-white dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                />
                {search && (
                  <button onClick={() => setSearch("")} className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-300 hover:text-gray-500 cursor-pointer">
                    <IconX size={14} />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {voters.length === 0 ? (
          <div className="text-center py-16 px-6">
            <IconUsers size={32} className="mx-auto text-gray-200 dark:text-gray-700 mb-3" />
            <p className="text-gray-400 font-bold text-sm">No voters assigned yet</p>
            <p className="text-gray-300 dark:text-gray-600 text-xs mt-1">Add a voter directly, upload an Excel file, or pick from the global voter pool.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-t border-b border-gray-100 dark:border-gray-800/40">
                  <th className="text-left px-4 sm:px-6 py-3 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Name</th>
                  <th className="text-left px-4 sm:px-6 py-3 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Matric</th>
                  <th className="text-left px-4 sm:px-6 py-3 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Email</th>
                  <th className="text-left px-4 sm:px-6 py-3 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Level</th>
                  <th className="text-left px-4 sm:px-6 py-3 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Dept</th>
                  <th className="text-left px-4 sm:px-6 py-3 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Constituency</th>
                  {requireAccreditation && (
                    <th className="text-left px-4 sm:px-6 py-3 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Accredited</th>
                  )}
                  <th
                    onClick={() => setVotedSortMode((prev) => NEXT_VOTED_SORT_MODE[prev])}
                    className="cursor-pointer select-none text-left px-4 sm:px-6 py-3 text-[10px] font-black text-gray-400 uppercase tracking-widest hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap"
                    title="Click to cycle sorting by voted status and serial number"
                  >
                    <span className="inline-flex items-center gap-1">
                      Voted
                      {votedSortMode === "voted_desc" && <IconChevronDown size={12} />}
                      {votedSortMode === "voted_asc" && <IconChevronUp size={12} />}
                    </span>
                  </th>
                  <th className="text-right px-4 sm:px-6 py-3 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-gray-800/30">
                {filtered.map((voter) => {
                  const name = voter.name || (voter as any).guest_voters?.name || "";
                  const matric = voter.matric_number || (voter as any).guest_voters?.matric_number || "";
                  const email = voter.email || (voter as any).guest_voters?.email || "";
                  const level = voter.level || (voter as any).guest_voters?.level || "";
                  const department = voter.department || (voter as any).guest_voters?.department || "";
                  const constituency = voter.constituency || (voter as any).guest_voters?.constituency || "";

                  return (
                    <tr key={voter.assignment_id || voter.voter_id} className="hover:bg-gray-50/70 dark:hover:bg-white/5 transition-colors group">
                      {editingVoterId === voter.voter_id ? (
                        <>
                          <td className="px-4 sm:px-6 py-2">
                            <input
                              type="text"
                              value={editVoterForm.name}
                              onChange={(e) => setEditVoterForm({ ...editVoterForm, name: e.target.value })}
                              className="w-full min-w-[130px] px-3 py-1.5 rounded-lg bg-gray-50 dark:bg-[#1a1a32] border border-blue-400 dark:border-blue-500/60 text-gray-900 dark:text-white text-sm font-medium outline-none focus:ring-1 focus:ring-blue-500"
                            />
                          </td>
                          <td className="px-4 sm:px-6 py-2">
                            <input
                              type="text"
                              value={editVoterForm.matric_number}
                              onChange={(e) => setEditVoterForm({ ...editVoterForm, matric_number: e.target.value })}
                              placeholder="Optional"
                              className="w-full min-w-[100px] px-3 py-1.5 rounded-lg bg-gray-50 dark:bg-[#1a1a32] border border-blue-400 dark:border-blue-500/60 text-gray-900 dark:text-white text-sm font-medium outline-none focus:ring-1 focus:ring-blue-500"
                            />
                          </td>
                          <td className="px-4 sm:px-6 py-2">
                            <input
                              type="email"
                              value={editVoterForm.email}
                              onChange={(e) => setEditVoterForm({ ...editVoterForm, email: e.target.value })}
                              className="w-full min-w-[165px] px-3 py-1.5 rounded-lg bg-gray-50 dark:bg-[#1a1a32] border border-blue-400 dark:border-blue-500/60 text-gray-900 dark:text-white text-sm font-medium outline-none focus:ring-1 focus:ring-blue-500"
                            />
                          </td>
                          <td className="px-4 sm:px-6 py-2">
                            <input
                              type="text"
                              value={editVoterForm.level}
                              onChange={(e) => setEditVoterForm({ ...editVoterForm, level: e.target.value })}
                              className="w-20 px-3 py-1.5 rounded-lg bg-gray-50 dark:bg-[#1a1a32] border border-blue-400 dark:border-blue-500/60 text-gray-900 dark:text-white text-sm font-medium outline-none focus:ring-1 focus:ring-blue-500"
                            />
                          </td>
                          <td className="px-4 sm:px-6 py-2">
                            <input
                              type="text"
                              value={editVoterForm.department}
                              onChange={(e) => setEditVoterForm({ ...editVoterForm, department: e.target.value })}
                              className="w-28 px-3 py-1.5 rounded-lg bg-gray-50 dark:bg-[#1a1a32] border border-blue-400 dark:border-blue-500/60 text-gray-900 dark:text-white text-sm font-medium outline-none focus:ring-1 focus:ring-blue-500"
                            />
                          </td>
                          <td className="px-4 sm:px-6 py-2">
                            <input
                              type="text"
                              value={editVoterForm.constituency}
                              onChange={(e) => setEditVoterForm({ ...editVoterForm, constituency: e.target.value })}
                              placeholder="e.g. A1"
                              className="w-24 px-3 py-1.5 rounded-lg bg-gray-50 dark:bg-[#1a1a32] border border-blue-400 dark:border-blue-500/60 text-gray-900 dark:text-white text-sm font-medium outline-none focus:ring-1 focus:ring-blue-500"
                            />
                          </td>
                          {requireAccreditation && (
                            <td className="px-4 sm:px-6 py-2">
                              <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${voter.is_accredited ? "bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300" : "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"}`}>
                                {voter.is_accredited ? "Accredited" : "Pending"}
                              </span>
                            </td>
                          )}
                          <td className="px-4 sm:px-6 py-2">
                            <VotedStatusCell
                              hasVoted={voter.has_voted}
                              voteSerial={voter.vote_serial}
                              votedAt={voter.voted_at}
                            />
                          </td>
                          <td className="px-4 sm:px-6 py-2 whitespace-nowrap">
                            {editVoterError && (
                              <p className="text-[11px] font-semibold text-red-600 dark:text-red-400 mb-1.5 text-right">{editVoterError}</p>
                            )}
                            <div className="flex items-center gap-1.5 justify-end">
                              <button
                                type="button"
                                onClick={handleSaveVoterEdit}
                                disabled={savingVoterEdit}
                                className="p-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-all cursor-pointer disabled:opacity-50"
                                title="Save changes"
                              >
                                {savingVoterEdit ? <IconLoader2 size={14} className="animate-spin" /> : <IconCheck size={14} />}
                              </button>
                              <button
                                type="button"
                                onClick={() => { setEditingVoterId(null); setEditVoterError(""); }}
                                className="p-2 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5 transition-all cursor-pointer"
                                title="Cancel"
                              >
                                <IconX size={14} />
                              </button>
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-4 sm:px-6 py-3 sm:py-3.5 font-bold text-gray-900 dark:text-white whitespace-nowrap">{name}</td>
                          <td className="px-4 sm:px-6 py-3 sm:py-3.5 font-medium text-gray-600 dark:text-gray-300 whitespace-nowrap">{matric}</td>
                          <td className="px-4 sm:px-6 py-3 sm:py-3.5 font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">{email}</td>
                          <td className="px-4 sm:px-6 py-3 sm:py-3.5 font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">{level}</td>
                          <td className="px-4 sm:px-6 py-3 sm:py-3.5 font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">{department}</td>
                          <td className="px-4 sm:px-6 py-3 sm:py-3.5 font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">{constituency}</td>
                          {requireAccreditation && (
                            <td className="px-4 sm:px-6 py-3 sm:py-3.5 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={togglingAccredId === voter.voter_id}
                                  onClick={() => handleToggleVoterAccreditation(voter)}
                                  title={voter.is_accredited ? "Click to revoke accreditation" : "Click to manually accredit"}
                                  className={`text-[10px] font-bold px-2.5 py-1 rounded-full cursor-pointer transition-opacity ${
                                    voter.is_accredited
                                      ? "bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300"
                                      : "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
                                  } ${togglingAccredId === voter.voter_id ? "opacity-50" : ""}`}
                                >
                                  {voter.is_accredited ? "Accredited" : "Pending"}
                                </button>
                                {!voter.is_accredited && email && (
                                  <button
                                    type="button"
                                    disabled={sendingAccreditation}
                                    onClick={() => handleSendAccreditationEmails([voter.voter_id])}
                                    title="Send accreditation link email"
                                    className="p-1.5 rounded-lg text-gray-400 hover:text-teal-600 dark:hover:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 transition-colors cursor-pointer"
                                  >
                                    <IconMail size={14} />
                                  </button>
                                )}
                              </div>
                            </td>
                          )}
                          <td className="px-4 sm:px-6 py-3 sm:py-3.5 whitespace-nowrap">
                            <VotedStatusCell
                              hasVoted={voter.has_voted}
                              voteSerial={voter.vote_serial}
                              votedAt={voter.voted_at}
                            />
                          </td>
                          <td className="px-4 sm:px-6 py-3 sm:py-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-1 justify-end">
                              <button
                                type="button"
                                onClick={() => startEditVoter(voter)}
                                className="p-2 rounded-lg text-gray-400 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-all cursor-pointer"
                                title="Edit voter details"
                              >
                                <IconPencil size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUnassign(voter.voter_id)}
                                className="p-2 rounded-lg text-gray-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-all cursor-pointer"
                                title="Remove from election"
                              >
                                <IconTrash size={14} />
                              </button>
                            </div>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {search && filtered.length === 0 && (
              <div className="text-center py-8 text-gray-400 text-sm font-medium">
                No voters matching &quot;{search}&quot;
              </div>
            )}
            {search && filtered.length > 0 && filtered.length < voters.length && (
              <div className="text-center py-3 text-gray-400 text-xs font-medium">
                Showing {filtered.length} of {voters.length} voters
              </div>
            )}
          </div>
        )}
      </div>

      {/* Voter Picker Modal */}
      <AnimatePresence>
        {showPicker && (
          <VoterPicker apiEndpoint="/api/guest/voters"
            assignedVoterIds={assignedVoterIds}
            onAssign={handleAssign}
            onClose={() => setShowPicker(false)}
          />
        )}
      </AnimatePresence>

      <VotingLinkEmailModal
        isOpen={showVotingLinkModal}
        onClose={() => setShowVotingLinkModal(false)}
        isGuest={true}
        electionId={electionId}
        electionTitle={electionTitle}
        startTime={startTime}
        endTime={endTime}
        notVotedCount={notVotedWithEmailCount}
        totalWithEmailCount={electionRecipients.length}
        defaultVotingUrl={`${siteBaseUrl.replace(/\/+$/, "")}/programs/guest-electoral-session/${electionId}/auth`}
        portalUrl={`${siteBaseUrl.replace(/\/+$/, "")}/programs/guest-electoral-session`}
        sending={sendingVotingLinks}
        onSend={handleSendVotingLinkEmails}
      />
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════
   RESULTS TAB - Anonymous election progress & analytics
   ══════════════════════════════════════════════════════════════════════ */

interface ResultsData {
  election: { id: string; title: string; status: string; is_open?: boolean; election_date: string | null; start_time: string | null; end_time: string | null; hide_live_results_from_admin?: boolean };
  is_results_hidden?: boolean;
  turnout: {
    total_voters: number;
    voted: number;
    not_voted: number;
    percentage: number;
    vote_tally_min?: number;
    vote_tally_max?: number;
  };
  positions: PositionResult[];
  timeline: { time: string; count: number }[];
  total_votes: number;
}

interface PositionResult {
  id: string;
  title: string;
  sort_order: number;
  allow_multiple?: boolean;
  min_selections?: number;
  max_selections?: number;
  total_votes: number;
  candidates: CandidateResult[];
  leader: CandidateResult | null;
  is_tied: boolean;
}

interface CandidateResult {
  id: string;
  name: string;
  image_url: string | null;
  votes: number;
  percentage: number;
}

/** Integer Y-axis ticks from yMax down to 0 (aligned with bar scale). */
function buildVoteChartTicks(yMax: number): number[] {
  const n = Math.max(1, Math.floor(yMax));
  if (n <= 12) return Array.from({ length: n + 1 }, (_, i) => n - i);
  const step = Math.max(1, Math.ceil(n / 5));
  const ticks: number[] = [];
  for (let v = n; v > 0; v -= step) ticks.push(v);
  ticks.push(0);
  return ticks;
}

/** SPE UI logo for election PDF backgrounds; baked opacity so text stays readable. */
const ELECTION_PDF_WATERMARK_PATH = "/election-pdf-watermark.png";
const ELECTION_PDF_WATERMARK_OPACITY = 0.11;

async function buildElectionPdfWatermarkDataUrl(imageSrc: string): Promise<{ dataUrl: string; aspect: number } | null> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = "anonymous";
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("watermark image load failed"));
      el.src = imageSrc;
    });
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) return null;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = ELECTION_PDF_WATERMARK_OPACITY;
    ctx.drawImage(img, 0, 0);
    ctx.globalAlpha = 1;
    return { dataUrl: canvas.toDataURL("image/png"), aspect: h / w };
  } catch {
    return null;
  }
}

async function buildElectionPdfImageDataUrl(imageSrc: string): Promise<string | null> {
  if (!imageSrc) return null;
  if (imageSrc.startsWith("data:")) return imageSrc;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = "anonymous";
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("logo image load failed"));
      el.src = imageSrc;
    });
    const w = img.naturalWidth || 100;
    const h = img.naturalHeight || 100;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    return canvas.toDataURL("image/png");
  } catch {
    try {
      const res = await fetch(imageSrc);
      const blob = await res.blob();
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || ""));
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  }
}

function hexToRgb(hex?: string): [number, number, number] {
  if (!hex) return [180, 15, 105];
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [isNaN(r) ? 180 : r, isNaN(g) ? 15 : g, isNaN(b) ? 105 : b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.substring(0, 2), 16);
    const g = parseInt(clean.substring(2, 4), 16);
    const b = parseInt(clean.substring(4, 6), 16);
    return [isNaN(r) ? 180 : r, isNaN(g) ? 15 : g, isNaN(b) ? 105 : b];
  }
  return [180, 15, 105];
}

function ResultsTab({ electionId }: { electionId: string }) {
  const [data, setData] = useState<ResultsData | null>(null);
  const [branding, setBranding] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedPositionId, setSelectedPositionId] = useState<string>("");
  const [resultsView, setResultsView] = useState<"chart" | "list">("chart");
  const [confettiBurstKey, setConfettiBurstKey] = useState<number>(0);
  const [showCoverPreviewModal, setShowCoverPreviewModal] = useState(false);
  const firedConfettiRef = useRef(false);

  const fetchResults = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const res = await fetch(`/api/guest/elections/${electionId}/results`, {
        headers: electionAuthHeaders(electionId),
        cache: "no-store",
      });
      if (res.ok) {
        const json = await res.json();
        setData(json);
        const isDone = json?.election?.status === "Completed" || json?.election?.is_open === false;
        if (isDone && !firedConfettiRef.current) {
          firedConfettiRef.current = true;
          setConfettiBurstKey((k) => k + 1);
        }
      }
    } catch {}
    setLoading(false);
    setRefreshing(false);
  };

  const isElectionCompleted =
    Boolean(data) &&
    (data?.election.status === "Completed" ||
      (!data?.election.is_open &&
        data?.election.status !== "Upcoming" &&
        data?.election.status !== "Draft"));

  const exportResultsPdf = async () => {
    if (!data) return;
    if (!isElectionCompleted) {
      showAlert(
        "The official election results PDF can only be downloaded after the election has been completed and voting is officially concluded.",
        { title: "PDF Export Unavailable" }
      );
      return;
    }
    const pdf = new jsPDF({ unit: "pt", format: "a4" });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();

    // Ensure branding is loaded
    let activeBranding = branding;
    if (!activeBranding) {
      try {
        const res = await fetch("/api/guest/profile");
        if (res.ok) activeBranding = await res.json();
      } catch {}
    }

    const logoSource = activeBranding?.logo_url || `${window.location.origin}/afas-logo.png`;
    const watermarkSource = activeBranding?.pdf_watermark_url || activeBranding?.logo_url || `${window.location.origin}/afas-logo.png`;

    const [logoDataUrl, watermark] = await Promise.all([
      buildElectionPdfImageDataUrl(logoSource),
      buildElectionPdfWatermarkDataUrl(watermarkSource),
    ]);

    const [pR, pG, pB] = hexToRgb(activeBranding?.pdf_primary_color);
    const headerTitle = String(
      activeBranding?.pdf_header_title ||
      activeBranding?.organization_full_name ||
      activeBranding?.organization_name ||
      "GUEST ELECTORAL SESSION"
    ).toUpperCase();
    const commissionTitle = String(
      activeBranding?.pdf_commission_title ||
      "INDEPENDENT ELECTORAL COMMISSION"
    ).toUpperCase();
    const institutionTitle = String(
      activeBranding?.pdf_institution_title ||
      "UNIVERSITY OF IBADAN"
    ).toUpperCase();
    const coverSubtitle = `${institutionTitle}, ${commissionTitle}`;

    const drawWatermark = () => {
      if (!watermark) return;
      const maxW = pageWidth * 0.75;
      const maxH = pageHeight * 0.48;
      let drawW = maxW;
      let drawH = drawW * watermark.aspect;
      if (drawH > maxH) {
        drawH = maxH;
        drawW = drawH / watermark.aspect;
      }
      const x = (pageWidth - drawW) / 2;
      const y = (pageHeight - drawH) / 2;
      pdf.addImage(watermark.dataUrl, "PNG", x, y, drawW, drawH);
    };

    const drawHeaderBrand = () => {
      if (logoDataUrl) {
        pdf.addImage(logoDataUrl, "PNG", 40, 18, 58, 58);
      }
      pdf.setFont("helvetica", "bold");
      pdf.setTextColor(pR, pG, pB);
      pdf.setFontSize(10);
      pdf.text(headerTitle, pageWidth - 40, 38, { align: "right" });
      pdf.setFontSize(8.5);
      pdf.setTextColor(71, 85, 105);
      pdf.text(commissionTitle, pageWidth - 40, 51, { align: "right" });
      pdf.setFontSize(8);
      pdf.setTextColor(100, 116, 139);
      pdf.text(institutionTitle, pageWidth - 40, 63, { align: "right" });
    };

    const prettyDate = (() => {
      if (!data.election.election_date) return "N/A";
      const dt = new Date(data.election.election_date);
      if (Number.isNaN(dt.getTime())) return String(data.election.election_date);
      return dt.toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    })();

    const timeWindow = formatVotingPeriodPdf(data.election.start_time, data.election.end_time);

    // Page 1: Cover Page
    drawWatermark();
    if (logoDataUrl) {
      const coverLogoW = 95;
      const coverLogoH = 95;
      pdf.addImage(logoDataUrl, "PNG", (pageWidth - coverLogoW) / 2, pageHeight / 2 - 150, coverLogoW, coverLogoH);
    }
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(pR, pG, pB);
    pdf.setFontSize(13);
    pdf.text(headerTitle, pageWidth / 2, pageHeight / 2 - 32, { align: "center" });
    pdf.setFontSize(10);
    pdf.setTextColor(100, 116, 139);
    pdf.text(coverSubtitle, pageWidth / 2, pageHeight / 2 - 14, { align: "center" });

    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(pR, pG, pB);
    pdf.setFontSize(28);
    pdf.text("OFFICIAL ELECTION RESULT", pageWidth / 2, pageHeight / 2 + 30, { align: "center" });

    pdf.setFontSize(15);
    pdf.setTextColor(51, 65, 85);
    pdf.text(String(data.election.title || "Election"), pageWidth / 2, pageHeight / 2 + 62, { align: "center" });


    // Page 2: Election Overview
    pdf.addPage();
    drawWatermark();
    drawHeaderBrand();

    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(pR, pG, pB);
    pdf.setFontSize(22);
    pdf.text("ELECTION OVERVIEW", pageWidth / 2, 230, { align: "center" });

    const overviewRows = [
      ["Election Title:", String(data.election.title || "N/A")],
      ["Election Date:", prettyDate],
      ["Total Registered Voters:", String(data.turnout.total_voters ?? 0)],
      ["Ballots counted:", String(data.turnout.voted ?? 0)],
      ["Not voted:", String(data.turnout.not_voted ?? 0)],
      ["Voting Period:", timeWindow],
    ];

    autoTable(pdf, {
      startY: 270,
      body: overviewRows,
      theme: "grid",
      styles: {
        fontSize: 11,
        textColor: [30, 41, 59],
        cellPadding: 8,
        lineColor: [203, 213, 225],
        lineWidth: 0.8,
        halign: "left",
      },
      columnStyles: {
        0: { fontStyle: "bold", textColor: [pR, pG, pB], cellWidth: 180 },
        1: { cellWidth: 315 },
      },
      margin: { left: 50, right: 50 },
    });


    // Pages 3..N: one position per page
    const positionsForPdf =
      data.positions.length > 0
        ? data.positions
        : [{ id: "empty", title: "Election Result", total_votes: 0, candidates: [{ id: "none", name: "No candidates yet", votes: 0, percentage: 0 }] as any }];

    positionsForPdf.forEach((pos, idx) => {
      pdf.addPage();
      drawWatermark();
      drawHeaderBrand();

      const rows = (pos.candidates.length
        ? pos.candidates
        : [{ id: "none", name: "No candidates yet", votes: 0, percentage: 0 } as any]
      ).map((cand: any, rowIdx: number) => {
        const candidateName = cand.id === "none_of_above" ? "Void" : String(cand.name);
        return [String(rowIdx + 1), candidateName, String(cand.votes), `${cand.percentage}%`];
      });

      const estimatedTableHeight = 34 + rows.length * 24;
      const blockHeight = 70 + estimatedTableHeight;
      const startY = Math.max(170, (pageHeight - blockHeight) / 2);

      pdf.setFontSize(18);
      pdf.setTextColor(pR, pG, pB);
      pdf.text(`${String(pos.title).toUpperCase()} ELECTION RESULT`, pageWidth / 2, startY, { align: "center" });

      pdf.setFont("helvetica", "bold");
      pdf.setTextColor(51, 65, 85);
      pdf.setFontSize(11);
      pdf.text(`Total Votes: ${pos.total_votes}`, pageWidth / 2, startY + 24, { align: "center" });

      autoTable(pdf, {
        startY: startY + 40,
        head: [["S/N", "CANDIDATE NAME", "VOTES RECEIVED", "PERCENTAGE (%)"]],
        body: rows,
        theme: "grid",
        headStyles: { fillColor: [pR, pG, pB], textColor: 255, fontStyle: "bold", fontSize: 10, halign: "center" },
        bodyStyles: { fontSize: 10, textColor: [30, 41, 59], halign: "center" },
        styles: { cellPadding: 6, lineColor: [203, 213, 225], lineWidth: 0.8, halign: "center" },
        columnStyles: {
          0: { halign: "center", cellWidth: 48 },
          1: { halign: "center" },
          2: { halign: "center", cellWidth: 110 },
          3: { halign: "center", cellWidth: 110 },
        },
        margin: { left: 40, right: 40 },
      });

      // Table rendered for position
    });

    // Add page numbers on all pages in a single dynamic final pass
    const pageCount = pdf.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      pdf.setPage(i);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(10);
      pdf.setTextColor(100, 116, 139);
      pdf.text(`Page ${i} of ${pageCount}`, pageWidth / 2, pageHeight - 24, { align: "center" });
    }

    const defaultPrefix = activeBranding?.organization_acronym || "Official";
    const safeTitle = String(data.election.title || `${defaultPrefix}-Election-Result`).replace(/[^a-z0-9-_]+/gi, "-");
    pdf.save(`${safeTitle}-Official-Result.pdf`);
  };

  useEffect(() => {
    fetchResults();
    fetch("/api/guest/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => {
        if (b) setBranding(b);
      })
      .catch(() => {});
    // Auto-refresh every 30 seconds
    const iv = setInterval(() => fetchResults(true), 30000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [electionId]);

  const syncPositions = data?.positions || [];
  useEffect(() => {
    if (!syncPositions.length) {
      setSelectedPositionId("");
      return;
    }
    if (!selectedPositionId || !syncPositions.some((pos) => pos.id === selectedPositionId)) {
      setSelectedPositionId(syncPositions[0].id);
    }
  }, [syncPositions, selectedPositionId]);

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <IconLoader2 className="animate-spin text-blue-600" size={32} />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="text-center py-20 bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border-2 border-dashed border-gray-100 dark:border-gray-800">
        <IconAlertCircle size={32} className="mx-auto text-gray-200 mb-3" />
        <p className="text-gray-400 font-bold text-sm">Failed to load results</p>
      </div>
    );
  }

  const turnout = data.turnout || {
    total_voters: 0,
    voted: 0,
    not_voted: 0,
    percentage: 0,
    vote_tally_min: 0,
    vote_tally_max: 0,
  };
  const positions = data.positions || [];
  const timeline = data.timeline || [];
  const total_votes = data.total_votes ?? 0;
  const tallyMin = turnout.vote_tally_min ?? turnout.voted;
  const tallyMax = turnout.vote_tally_max ?? turnout.voted;
  const tallySpread = tallyMin !== tallyMax;
  const racesAligned = !tallySpread && positions.length > 0;
  const maxTimelineCount = timeline.length > 0 ? Math.max(...timeline.map((t) => t.count), 1) : 1;
  const selectedPosition = positions.find((pos) => pos.id === selectedPositionId) || positions[0] || null;
  const displayCandidates = selectedPosition?.candidates?.length
    ? selectedPosition.candidates
    : [
        {
          id: "placeholder",
          name: "No candidates yet",
          image_url: null,
          votes: 0,
          percentage: 0,
        },
      ];
  const chartVoteCounts = displayCandidates
    .filter((c) => c.id !== "placeholder")
    .map((c) => c.votes);
  const maxSelectedVotes = chartVoteCounts.length ? Math.max(...chartVoteCounts) : 0;
  const yMax = Math.max(1, maxSelectedVotes);
  const yAxisTicksAsc = [...buildVoteChartTicks(yMax)].sort((a, b) => a - b);

  const chartData = displayCandidates.map((c) => {
    const rawName = c.name || (c.id === "none_of_above" ? "Void" : "Candidate");
    return {
      shortLabel: rawName.length > 12 ? `${rawName.slice(0, 12)}...` : rawName,
      fullName: rawName,
      votes: c.votes,
      fill: c.id === "placeholder" ? "#cbd5e1" : c.id === "none_of_above" ? "#f59e0b" : "#3b82f6",
    };
  });

  const listVoteSum = displayCandidates
    .filter((c) => c.id !== "placeholder")
    .reduce((acc, c) => acc + c.votes, 0);

  const isElectionDone = isElectionCompleted;

  return (
    <div className="space-y-6">
      {confettiBurstKey > 0 && <GlitterConfetti key={confettiBurstKey} />}

      {/* Celebratory Banner on Completion */}
      {isElectionDone && (
        <div className="bg-gradient-to-r from-emerald-500/10 via-purple-500/10 to-pink-500/10 border border-emerald-500/20 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xs">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-emerald-200">
              <IconConfetti size={22} />
            </div>
            <div>
              <h4 className="text-sm font-black text-gray-900 tracking-tight flex items-center gap-2">
                Election Concluded &amp; Results Certified
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase tracking-wider">
                  Final
                </span>
              </h4>
              <p className="text-xs text-gray-500 font-medium mt-0.5">
                Voting is officially closed. All ballots are counted, winner standings calculated, and the official report is ready for export.
              </p>
            </div>
          </div>
          <button
            onClick={() => setConfettiBurstKey((prev) => prev + 1)}
            className="px-4 py-2 rounded-xl bg-white dark:bg-[#131326] hover:bg-gray-50 dark:hover:bg-white/5 text-gray-800 dark:text-gray-200 text-xs font-bold border border-gray-200 dark:border-gray-700 shadow-xs transition-all flex items-center gap-1.5 shrink-0 hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
          >
            <IconSparkles size={14} className="text-amber-500" />
            Celebrate
          </button>
        </div>
      )}

      {/* Refresh bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-gray-400 font-medium">
          Results auto-refresh every 30s. All data is anonymous.
        </p>
        <div className="flex items-center gap-2.5 w-full sm:w-auto justify-between sm:justify-end">
          {!data.is_results_hidden && (
            <>
              <button
                type="button"
                onClick={() => setShowCoverPreviewModal(true)}
                className="flex items-center gap-1.5 px-3 sm:px-3.5 py-2 sm:py-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-900/50 text-xs font-black uppercase tracking-wider transition-colors border border-purple-200 dark:border-purple-800/40 cursor-pointer shrink-0"
                title="Preview Cover Page of Results PDF"
              >
                <IconEye size={14} /> Preview Cover
              </button>
              <button
              onClick={() => {
                if (!isElectionCompleted) {
                  showAlert(
                    "The official election results PDF can only be downloaded after the election has been completed and voting is officially concluded.",
                    { title: "PDF Export Unavailable" }
                  );
                  return;
                }
                exportResultsPdf();
              }}
              className={
                isElectionCompleted
                  ? "flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-black uppercase tracking-wider sm:tracking-widest hover:bg-emerald-700 transition-colors shadow-md shadow-emerald-200 dark:shadow-none cursor-pointer"
                  : "flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gray-100 dark:bg-white/5 text-gray-400 dark:text-gray-500 text-xs font-black uppercase tracking-wider sm:tracking-widest border border-gray-200 dark:border-white/10 hover:bg-gray-200/60 dark:hover:bg-white/10 transition-colors cursor-pointer"
              }
              title={
                isElectionCompleted
                  ? "Export Official Results PDF"
                  : "PDF export is only available when the election has completed"
              }
            >
              {isElectionCompleted ? (
                <>
                  <IconDownload size={14} /> Export PDF
                </>
              ) : (
                <>
                  <IconLock size={14} /> Export PDF (Locked)
                </>
              )}
            </button>
            </>
          )}
          <button
            onClick={() => fetchResults(true)}
            disabled={refreshing}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-xs font-bold text-blue-600 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors shrink-0 cursor-pointer"
          >
            <IconRefresh size={14} className={refreshing ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      {/* Turnout Overview */}
      <div className="bg-white dark:bg-[#131326] p-4 sm:p-6 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm">
        <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-widest mb-4 sm:mb-6">
          Turnout Overview
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-6">
          <div>
            <p className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white">{turnout.percentage}%</p>
            <p className="text-[11px] sm:text-xs font-bold text-gray-400 mt-1">Voter Turnout</p>
          </div>
          <div>
            <p className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400">{turnout.voted}</p>
            <p className="text-[11px] sm:text-xs font-bold text-gray-400 mt-1">Ballots counted</p>
          </div>
          <div>
            <p className="text-2xl sm:text-3xl font-black text-gray-400 dark:text-gray-500">{turnout.not_voted}</p>
            <p className="text-[11px] sm:text-xs font-bold text-gray-400 mt-1">Haven&apos;t Voted</p>
          </div>
          <div>
            <p className="text-2xl sm:text-3xl font-black text-blue-600 dark:text-blue-400">{total_votes}</p>
            <p className="text-[11px] sm:text-xs font-bold text-gray-400 mt-1">Selections (all races)</p>
          </div>
        </div>

        {tallySpread && (
          <div className="mt-4 sm:mt-5 rounded-2xl border border-amber-200 dark:border-amber-900/40 bg-amber-50/90 dark:bg-amber-950/20 px-4 py-3 text-[11px] text-amber-950 dark:text-amber-200 leading-relaxed">
            <p className="font-black uppercase tracking-wider text-amber-900 dark:text-amber-300 mb-1">
              Races show different vote totals ({tallyMin} to {tallyMax})
            </p>
            <p>
              Ballots counted uses the <span className="font-semibold">minimum</span> across races ({tallyMin}).
            </p>
          </div>
        )}

        {/* Turnout bar */}
        <div className="mt-5 sm:mt-6">
          <div className="flex justify-between items-center mb-1.5">
            <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Progress</span>
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400">{turnout.voted}/{turnout.total_voters}</span>
          </div>
          <div className="w-full h-3 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-blue-600 rounded-full"
              initial={{ width: 0 }}
              animate={{ width: `${turnout.percentage}%` }}
              transition={{ duration: 0.8, ease: "easeOut" }}
            />
          </div>
        </div>
      </div>

      {data.is_results_hidden ? (
        <div className="bg-white dark:bg-[#131326] p-6 sm:p-12 rounded-2xl sm:rounded-[2rem] border border-amber-100 dark:border-amber-900/30 shadow-sm text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
            <IconLock size={28} />
          </div>
          <h3 className="text-xl font-black text-gray-900 dark:text-white">
            Results Sealed from Admin During Active Voting
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 font-medium max-w-lg mx-auto leading-relaxed">
            This election was created with live results concealment enabled. Candidate tallies, scores, and winners remain sealed and hidden from all administrators while the election is active.
          </p>
          <div className="pt-2 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-bold border border-amber-200 dark:border-transparent">
            <IconClock size={14} /> Full results will unlock automatically once this election is Completed
          </div>
        </div>
      ) : (
        <>
          {/* Position pills + selected-position results */}
          <div className="bg-white dark:bg-[#131326] p-4 sm:p-6 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-gray-50 dark:border-transparent shadow-sm">
            <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-widest mb-4">
              Positions
            </h3>
            {positions.length === 0 ? (
              <p className="text-sm text-gray-400 font-medium">No positions configured yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {positions.map((pos) => (
                  <button
                    key={pos.id}
                    onClick={() => setSelectedPositionId(pos.id)}
                    className={`px-4 py-2 rounded-full text-xs font-black uppercase tracking-widest transition-all cursor-pointer ${
                      selectedPosition?.id === pos.id
                        ? "bg-blue-600 text-white shadow-md shadow-blue-200 dark:shadow-none"
                        : "bg-gray-100 dark:bg-[#1a1a32] text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-800"
                    }`}
                  >
                    {pos.title}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-[#131326] p-4 sm:p-6 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-gray-50 dark:border-transparent shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 sm:mb-6">
              <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-widest flex items-center gap-2">
                <IconChartBar size={14} className="text-blue-500" />
                {selectedPosition ? `${selectedPosition.title} Results` : "Candidate Results"}
              </h3>
              <div className="flex items-center gap-2">
                <div className="flex items-center bg-gray-100 dark:bg-[#1a1a32] p-1 rounded-xl">
                  <button
                    onClick={() => setResultsView("chart")}
                    className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors cursor-pointer ${
                      resultsView === "chart" ? "bg-white dark:bg-[#252542] text-blue-600 dark:text-blue-400 shadow-sm" : "text-gray-500 dark:text-gray-400"
                    }`}
                  >
                    Chart
                  </button>
                  <button
                    onClick={() => setResultsView("list")}
                    className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors cursor-pointer ${
                      resultsView === "list" ? "bg-white dark:bg-[#252542] text-blue-600 dark:text-blue-400 shadow-sm" : "text-gray-500 dark:text-gray-400"
                    }`}
                  >
                    List
                  </button>
                </div>
                {selectedPosition && (
                  <span className="text-[10px] font-bold text-gray-400 bg-gray-100 dark:bg-[#1a1a32] px-2.5 py-1 rounded-full">
                    {selectedPosition.total_votes} vote{selectedPosition.total_votes !== 1 ? "s" : ""}
                  </span>
                )}
              </div>
            </div>

        {resultsView === "list" && selectedPosition && selectedPosition.candidates.length > 0 && (
          <div className="mb-6 flex flex-wrap gap-2">
            {selectedPosition.candidates.map((cand) => (
              <div
                key={`pill-candidate-${cand.id}`}
                className={`flex items-center gap-2 rounded-full pl-1.5 pr-3 py-1 border ${
                  cand.id === "none_of_above"
                    ? "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-transparent text-amber-700 dark:text-amber-300"
                    : "bg-gray-50 dark:bg-[#1a1a32] border-gray-100 dark:border-transparent"
                }`}
              >
                {cand.id === "none_of_above" ? (
                  <div className="w-6 h-6 rounded-full bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 flex items-center justify-center text-[10px] font-black">
                    Ø
                  </div>
                ) : cand.image_url ? (
                  <img src={cand.image_url} alt={cand.name} className="w-6 h-6 rounded-full object-cover" />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center text-[10px] font-black">
                    {cand.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <span className={`text-[11px] font-bold ${cand.id === "none_of_above" ? "text-amber-700 dark:text-amber-300" : "text-gray-600 dark:text-gray-300"}`}>
                  {cand.name}
                </span>
              </div>
            ))}
          </div>
        )}

        {resultsView === "chart" ? (
          <div className="border border-gray-100 dark:border-gray-800 rounded-2xl p-3 sm:p-5">
            <div className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2">
              Votes (this position), max {yMax}
            </div>
            <div className="w-full h-[280px] sm:h-[300px] min-h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 28, right: 8, left: -20, bottom: 4 }}
                  barCategoryGap="18%"
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="shortLabel"
                    tick={{ fontSize: 10, fill: "#64748b", fontWeight: 600 }}
                    interval={0}
                    tickLine={false}
                    axisLine={{ stroke: "#e2e8f0" }}
                  />
                  <YAxis
                    domain={[0, yMax]}
                    ticks={yAxisTicksAsc}
                    allowDecimals={false}
                    width={40}
                    tick={{ fontSize: 11, fill: "#64748b", fontWeight: 700 }}
                    tickLine={false}
                    axisLine={{ stroke: "#e2e8f0" }}
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(241, 245, 249, 0.1)" }}
                    formatter={(value: number | string) => [
                      `${value} vote${Number(value) !== 1 ? "s" : ""}`,
                      "Votes",
                    ]}
                    labelFormatter={(_label, payload) => {
                      const row = payload?.[0]?.payload as { fullName?: string } | undefined;
                      return row?.fullName ?? "";
                    }}
                  />
                  <Bar dataKey="votes" radius={[6, 6, 0, 0]} maxBarSize={56} isAnimationActive animationDuration={450}>
                    {chartData.map((row, i) => (
                      <Cell key={`bar-${row.fullName}-${i}`} fill={row.fill} />
                    ))}
                    <LabelList dataKey="votes" position="top" fill="#94a3b8" fontSize={11} fontWeight={800} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="flex justify-around gap-1.5 sm:gap-2 pl-2 sm:pl-5 pr-1 sm:pr-2 pt-3 border-t border-gray-50 dark:border-gray-800 mt-1 overflow-x-auto">
              {displayCandidates.map((cand, idx) => {
                const isPlaceholder = cand.id === "placeholder";
                const isNoneOfAbove = cand.id === "none_of_above";
                return (
                  <div key={`chart-legend-${cand.id}-${idx}`} className="flex-1 max-w-28 flex flex-col items-center gap-1 min-w-0">
                    {isPlaceholder ? (
                      <div className="w-8 sm:w-9 h-8 sm:h-9 rounded-full bg-gray-100 dark:bg-[#1a1a32] text-gray-400 flex items-center justify-center text-[10px] font-black shrink-0">
                        
                      </div>
                    ) : isNoneOfAbove ? (
                      <div className="w-8 sm:w-9 h-8 sm:h-9 rounded-full bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 flex items-center justify-center text-[10px] font-black shrink-0">
                        Ø
                      </div>
                    ) : cand.image_url ? (
                      <img
                        src={cand.image_url}
                        alt={cand.name}
                        className="w-8 sm:w-9 h-8 sm:h-9 rounded-full object-cover shrink-0 ring-2 ring-gray-100 dark:ring-gray-800"
                      />
                    ) : (
                      <div className="w-8 sm:w-9 h-8 sm:h-9 rounded-full bg-blue-100 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center text-[10px] font-black shrink-0">
                        {cand.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <span
                      className={`text-[9px] sm:text-[10px] font-bold text-center leading-tight line-clamp-2 sm:line-clamp-3 break-words w-full ${
                        isPlaceholder ? "text-gray-400" : isNoneOfAbove ? "text-amber-700 dark:text-amber-300" : "text-gray-600 dark:text-gray-300"
                      }`}
                    >
                      {isPlaceholder ? "" : cand.name}
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="pl-1 pt-2 text-[10px] text-gray-400 font-medium">
              Hover a bar for vote count; List view shows the full table.
            </p>
          </div>
        ) : (
          <div className="border border-gray-100 dark:border-gray-800 rounded-2xl overflow-hidden">
            <div className="grid grid-cols-[1fr_auto_auto] gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3 border-b border-gray-100 dark:border-gray-800 text-[10px] font-black text-gray-400 uppercase tracking-widest">
              <span>Candidate</span>
              <span>Votes</span>
              <span>Percent</span>
            </div>
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {displayCandidates.map((cand, idx) => {
                const isPlaceholder = cand.id === "placeholder";
                const isNoneOfAbove = cand.id === "none_of_above";
                return (
                  <div key={`${cand.id}-list-${idx}`} className="grid grid-cols-[1fr_auto_auto] gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3 items-center">
                    <div className="flex items-center gap-2 min-w-0">
                      {isPlaceholder ? (
                        <div className="w-7 sm:w-8 h-7 sm:h-8 rounded-full bg-gray-100 dark:bg-[#1a1a32] text-gray-400 flex items-center justify-center text-[10px] font-black shrink-0"></div>
                      ) : isNoneOfAbove ? (
                        <div className="w-7 sm:w-8 h-7 sm:h-8 rounded-full bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 flex items-center justify-center text-[10px] font-black shrink-0">Ø</div>
                      ) : cand.image_url ? (
                        <img src={cand.image_url} alt={cand.name} className="w-7 sm:w-8 h-7 sm:h-8 rounded-full object-cover shrink-0" />
                      ) : (
                        <div className="w-7 sm:w-8 h-7 sm:h-8 rounded-full bg-blue-100 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center text-[10px] font-black shrink-0">
                          {cand.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <span className={`text-xs sm:text-sm font-bold truncate ${isPlaceholder ? "text-gray-400" : isNoneOfAbove ? "text-amber-700 dark:text-amber-300" : "text-gray-700 dark:text-gray-200"}`}>
                        {cand.name}
                      </span>
                    </div>
                    <span className={`text-xs sm:text-sm font-black text-right ${isNoneOfAbove ? "text-amber-700 dark:text-amber-300" : "text-gray-800 dark:text-white"}`}>{cand.votes}</span>
                    <span className="text-[11px] sm:text-xs font-bold text-gray-500 dark:text-gray-400 text-right">{cand.percentage}%</span>
                  </div>
                );
              })}
            </div>
            {selectedPosition && displayCandidates.some((c) => c.id !== "placeholder") && (
              <div className="grid grid-cols-[1fr_auto_auto] gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3 bg-slate-50 dark:bg-[#1a1a32] border-t border-gray-200 dark:border-gray-800 items-center">
                <span className="text-xs font-black text-slate-700 dark:text-slate-300 uppercase tracking-wide">Total (sum of rows)</span>
                <span className="text-sm font-black text-slate-900 dark:text-white text-right tabular-nums">{listVoteSum}</span>
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 text-right">
                  {listVoteSum === selectedPosition.total_votes ? "Matches race total" : `Race ${selectedPosition.total_votes}`}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Voting Timeline */}
      {timeline.length > 0 && (
        <div className="bg-white dark:bg-[#131326] p-4 sm:p-6 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-gray-50 dark:border-transparent shadow-sm">
          <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-widest mb-4 sm:mb-6 flex items-center gap-2">
            <IconClock size={14} className="text-blue-500" /> Voting Activity
          </h3>
          <div className="flex items-end gap-1 h-32">
            {timeline.map((bucket, i) => {
              const height = (bucket.count / maxTimelineCount) * 100;
              const timeLabel = new Date(bucket.time).toLocaleTimeString("en-US", { hour: "numeric", hour12: true });
              return (
                <div key={i} className="flex-1 flex flex-col items-center gap-1 group relative">
                  <div className="absolute -top-6 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity bg-gray-900 text-white text-[10px] font-bold px-2 py-1 rounded-lg whitespace-nowrap pointer-events-none z-10">
                    {bucket.count} vote{bucket.count !== 1 ? "s" : ""} at {timeLabel}
                  </div>
                  <motion.div
                    className="w-full bg-blue-500 rounded-t-md min-h-[2px]"
                    initial={{ height: 0 }}
                    animate={{ height: `${Math.max(height, 2)}%` }}
                    transition={{ duration: 0.5, delay: i * 0.03 }}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex justify-between mt-2 text-[10px] font-bold text-gray-400">
            {timeline.length > 0 && (
              <>
                <span>{new Date(timeline[0].time).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })}</span>
                <span>{new Date(timeline[timeline.length - 1].time).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })}</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Empty state note when no votes at all */}
      {total_votes === 0 && (
        <div className="text-center py-8 bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border border-dashed border-gray-200 dark:border-gray-800">
          <p className="text-gray-400 font-bold text-sm">No votes cast yet.</p>
          <p className="text-gray-300 dark:text-gray-600 text-xs mt-1">The chart stays visible and will update as ballots are submitted.</p>
        </div>
      )}
        </>
      )}

      {/* Cover Page Preview Modal */}
      {showCoverPreviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="relative w-full max-w-lg bg-white dark:bg-[#131326] rounded-3xl shadow-2xl border border-gray-200 dark:border-gray-800 overflow-hidden max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-purple-500" />
                <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-wider">
                  Official PDF Cover Page Preview
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCoverPreviewModal(false)}
                className="w-8 h-8 rounded-full bg-gray-100 dark:bg-white/5 flex items-center justify-center text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                <IconX size={16} />
              </button>
            </div>

            {/* Modal Body: A4 Paper Preview */}
            <div className="p-4 sm:p-6 overflow-y-auto bg-slate-50 dark:bg-black/20 flex justify-center">
              <div className="w-full max-w-md bg-white rounded-2xl p-6 sm:p-8 shadow-md border border-slate-200 text-slate-800 relative overflow-hidden flex flex-col items-center text-center space-y-5">
                {/* Watermark in background */}
                {(branding?.pdf_watermark_url || branding?.logo_url) && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.08] select-none p-6">
                    <img
                      src={branding?.pdf_watermark_url || branding?.logo_url}
                      alt="Watermark"
                      className="max-w-[75%] max-h-[75%] object-contain"
                    />
                  </div>
                )}

                <div className="w-20 h-20 rounded-2xl bg-white border border-slate-200 p-2 flex items-center justify-center shrink-0 shadow-xs">
                  {branding?.logo_url || branding?.pdf_watermark_url ? (
                    <img
                      src={branding?.logo_url || branding?.pdf_watermark_url}
                      alt="Logo"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <IconPhoto size={32} className="text-slate-300" />
                  )}
                </div>

                <div className="space-y-1">
                  <h4
                    className="text-sm sm:text-base font-black tracking-tight uppercase leading-snug"
                    style={{ color: branding?.pdf_primary_color || "#B40F69" }}
                  >
                    {branding?.pdf_header_title || branding?.organization_full_name || branding?.organization_name || "GUEST ORGANIZATION"}
                  </h4>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    {branding?.pdf_commission_title || "INDEPENDENT ELECTORAL COMMISSION"}
                  </p>
                  <p className="text-[9px] font-semibold text-slate-400 uppercase tracking-widest">
                    {branding?.pdf_institution_title || "UNIVERSITY OF IBADAN"}
                  </p>
                </div>

                <div
                  className="w-16 h-1 rounded-full"
                  style={{ backgroundColor: branding?.pdf_primary_color || "#B40F69" }}
                />

                <div className="space-y-1">
                  <h3
                    className="text-xl sm:text-2xl font-black tracking-tight uppercase"
                    style={{ color: branding?.pdf_primary_color || "#B40F69" }}
                  >
                    OFFICIAL ELECTION RESULT
                  </h3>
                  <p className="text-xs sm:text-sm font-bold text-slate-700">
                    {data.election.title || "Election"}
                  </p>
                </div>

                <div className="w-full pt-4 border-t border-slate-100 flex items-center justify-between text-[9px] font-semibold text-slate-400">
                  <span>Certified Digital Seal</span>
                  <span className="font-bold">Page 1 of Document</span>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-[#131326] flex items-center justify-between text-xs">
              <span className="text-gray-500 text-[11px]">Full results PDF unlocks when voting completes.</span>
              <button
                type="button"
                onClick={() => setShowCoverPreviewModal(false)}
                className="px-4 py-2 rounded-xl bg-gray-200 dark:bg-white/10 hover:bg-gray-300 dark:hover:bg-white/20 font-bold text-gray-800 dark:text-gray-200 transition-colors cursor-pointer"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

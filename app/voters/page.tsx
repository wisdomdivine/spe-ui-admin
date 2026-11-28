"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { showAlert, showConfirm } from "@/components/CustomDialog";
import { motion, AnimatePresence } from "framer-motion";
import {
  IconLoader2,
  IconPlus,
  IconTrash,
  IconUsers,
  IconSearch,
  IconX,
  IconUpload,
  IconUserPlus,
  IconFileSpreadsheet,
  IconAlertCircle,
  IconCircleCheck,
  IconPencil,
  IconCheck,
  IconFilter,
  IconMail,
  IconArrowLeft,
  IconChevronLeft,
  IconChevronRight,
} from "@tabler/icons-react";
import EmailCampaignEditor, { Recipient } from "@/components/EmailCampaignEditor";
import CustomDropdown from "@/components/CustomDropdown";

/* ── Types ── */
interface Voter {
  id: string;
  name: string;
  matric_number: string | null;
  email: string;
  level: string | null;
  department: string | null;
  constituency: string | null;
  created_at: string;
  updated_at: string;
}

export default function VotersPage() {
  const [voters, setVoters] = useState<Voter[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState("");
  const [constituencyFilter, setConstituencyFilter] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);

  // Add form
  const [showAdd, setShowAdd] = useState(false);
  const [newVoter, setNewVoter] = useState({ name: "", matric_number: "", email: "", level: "", department: "", constituency: "" });
  const [addingVoter, setAddingVoter] = useState(false);
  const [addError, setAddError] = useState("");

  // Upload
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<{ imported?: number; skipped?: number; duplicates?: number; error?: string } | null>(null);

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  // Email composer
  const [showEmailEditor, setShowEmailEditor] = useState(false);

  // Inline edit
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editData, setEditData] = useState({ name: "", matric_number: "", email: "", level: "", department: "", constituency: "" });
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");

  const fetchVoters = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (levelFilter) params.set("level", levelFilter);
      if (constituencyFilter) params.set("constituency", constituencyFilter);
      params.set("all", "true");
      const res = await fetch(`/api/voters?${params}`);
      if (res.ok) {
        const data = await res.json();
        setVoters(data.voters || []);
        setTotal(data.total || 0);
      }
    } catch {}
    setLoading(false);
  }, [search, levelFilter, constituencyFilter]);

  useEffect(() => {
    const timeout = setTimeout(fetchVoters, 300);
    return () => clearTimeout(timeout);
  }, [fetchVoters]);

  // Reset page when search, level filter, constituency filter, or itemsPerPage changes
  useEffect(() => {
    setCurrentPage(1);
  }, [search, levelFilter, constituencyFilter, itemsPerPage]);

  // Pagination calculations
  const totalPages = Math.max(1, Math.ceil(voters.length / itemsPerPage));
  const safeCurrentPage = Math.min(currentPage, totalPages);

  const paginatedVoters = useMemo(() => {
    const start = (safeCurrentPage - 1) * itemsPerPage;
    return voters.slice(start, start + itemsPerPage);
  }, [voters, safeCurrentPage, itemsPerPage]);

  const showingStart = voters.length === 0 ? 0 : (safeCurrentPage - 1) * itemsPerPage + 1;
  const showingEnd = Math.min(safeCurrentPage * itemsPerPage, voters.length);

  const paginationRange = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    if (safeCurrentPage <= 4) {
      return [1, 2, 3, 4, 5, "...", totalPages];
    }
    if (safeCurrentPage >= totalPages - 3) {
      return [1, "...", totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    }
    return [1, "...", safeCurrentPage - 1, safeCurrentPage, safeCurrentPage + 1, "...", totalPages];
  }, [safeCurrentPage, totalPages]);

  // Unique levels and constituencies for filter dropdowns
  const uniqueLevels = [...new Set(voters.map((v) => v.level).filter(Boolean))] as string[];
  const uniqueConstituencies = [...new Set(voters.map((v) => v.constituency).filter(Boolean))] as string[];

  /* ── Actions ── */
  const handleAddVoter = async () => {
    if (!newVoter.name.trim() || !newVoter.email.trim()) return;
    setAddError("");
    setAddingVoter(true);
    try {
      const res = await fetch("/api/voters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newVoter,
          name: newVoter.name.trim(),
          matric_number: newVoter.matric_number.trim() || null,
          email: newVoter.email.trim(),
          constituency: newVoter.constituency.trim() || null,
        }),
      });
      if (res.ok) {
        setNewVoter({ name: "", matric_number: "", email: "", level: "", department: "", constituency: "" });
        setShowAdd(false);
        fetchVoters();
      } else {
        const d = await res.json();
        setAddError(d.error || "Failed to add voter");
      }
    } catch {
      setAddError("Failed to add voter");
    }
    setAddingVoter(false);
  };

  const handleUpload = async (file: File) => {
    setUploading(true);
    setUploadResult(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/voters", { method: "POST", body: formData });
      const data = await res.json();
      if (res.ok) {
        setUploadResult({ imported: data.imported, skipped: data.skipped, duplicates: data.duplicates });
        fetchVoters();
      } else {
        setUploadResult({ error: data.error });
      }
    } catch {
      setUploadResult({ error: "Upload failed" });
    }
    setUploading(false);
  };

  const handleDeleteSingle = async (id: string) => {
    if (!(await showConfirm("Delete this voter from the pool? They will be removed from all elections."))) return;
    const res = await fetch("/api/voters", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      await showAlert(d.error || "Delete failed");
      return;
    }
    setSelectedIds((prev) => { const s = new Set(prev); s.delete(id); return s; });
    fetchVoters();
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!(await showConfirm(`Delete ${selectedIds.size} voter${selectedIds.size > 1 ? "s" : ""}? They will be removed from all elections.`)))
      return;
    setBulkDeleting(true);
    const ids = Array.from(selectedIds);
    const res = await fetch("/api/voters", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      await showAlert(d.error || "Bulk delete failed");
      setBulkDeleting(false);
      return;
    }
    setSelectedIds(new Set());
    await fetchVoters();
    setBulkDeleting(false);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const s = new Set(prev);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return s;
    });
  };

  const isAllCurrentPageSelected = paginatedVoters.length > 0 && paginatedVoters.every((v) => selectedIds.has(v.id));

  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (isAllCurrentPageSelected) {
        paginatedVoters.forEach((v) => next.delete(v.id));
      } else {
        paginatedVoters.forEach((v) => next.add(v.id));
      }
      return next;
    });
  };

  const startEdit = (voter: Voter) => {
    setEditError("");
    setEditingId(voter.id);
    setEditData({
      name: voter.name,
      matric_number: voter.matric_number || "",
      email: voter.email,
      level: voter.level || "",
      department: voter.department || "",
      constituency: voter.constituency || "",
    });
  };

  const handleEditSave = async () => {
    if (!editingId) return;
    setEditSaving(true);
    setEditError("");
    const res = await fetch("/api/voters", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: editingId, ...editData }),
    });
    if (res.ok) {
      setEditingId(null);
      await fetchVoters();
    } else {
      const d = await res.json().catch(() => ({}));
      setEditError(d.error || "Could not save changes");
    }
    setEditSaving(false);
  };

  // Map voters to email recipients
  const emailRecipients: Recipient[] = voters
    .filter((v) => v.email)
    .map((v) => ({
      id: v.id,
      email: v.email,
      label: v.name,
      sublabel: [v.level ? `${v.level} Level` : null, v.department].filter(Boolean).join(", ") || undefined,
      badge: v.level || undefined,
      badgeColor: "blue" as const,
    }));

  if (showEmailEditor) {
    return (
      <div className="p-4 sm:p-6 lg:p-12">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-7xl mx-auto">
          <button
            onClick={() => setShowEmailEditor(false)}
            className="flex items-center gap-2 text-gray-500 hover:text-gray-700 dark:text-gray-300 font-bold text-sm mb-6 transition-colors"
          >
            <IconArrowLeft size={16} /> Back to Voters
          </button>
          <EmailCampaignEditor
            title="Email Voters"
            subtitle="Compose and send emails to voters in the pool."
            source="voters"
            recipients={emailRecipients}
            loadingRecipients={loading}
            recipientCountLabel={`${emailRecipients.length} voters with email addresses`}
            includeUnsubscribe={false}
            onSendComplete={() => setShowEmailEditor(false)}
          />
        </motion.div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-12">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-7xl mx-auto">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8 sm:mb-10">
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <h2 className="text-3xl sm:text-4xl font-black text-gray-900 dark:text-white tracking-tight">Voters</h2>
              <span className="text-sm font-bold text-gray-400 bg-gray-100 dark:bg-gray-800 px-3 py-1 rounded-full">{total}</span>
            </div>
            <p className="text-gray-500 font-medium text-sm sm:text-base">Manage the global voter pool. Assign voters to elections from here.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full md:w-auto">
            <button
              onClick={() => setShowEmailEditor(true)}
              className="flex-1 sm:flex-none justify-center flex items-center gap-2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 px-4 sm:px-5 py-3 rounded-xl sm:rounded-2xl font-bold text-xs sm:text-sm hover:bg-emerald-100 transition-colors cursor-pointer"
            >
              <IconMail size={16} /> Send Email
            </button>
            <label className="flex-1 sm:flex-none justify-center flex items-center gap-2 cursor-pointer bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 px-4 sm:px-5 py-3 rounded-xl sm:rounded-2xl font-bold text-xs sm:text-sm hover:bg-blue-100 transition-colors">
              <IconUpload size={16} />
              {uploading ? "Uploading..." : "Upload Excel"}
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUpload(file);
                  e.target.value = "";
                }}
              />
            </label>
            <button
              onClick={() => { setShowAdd(!showAdd); setAddError(""); }}
              className="w-full sm:w-auto justify-center flex items-center gap-2 bg-blue-600 text-white px-5 sm:px-6 py-3 rounded-xl sm:rounded-2xl font-bold text-xs sm:text-sm hover:bg-blue-700 transition-colors shadow-lg shadow-blue-200 cursor-pointer"
            >
              <IconPlus size={18} /> Add Voter
            </button>
          </div>
        </header>

        {/* Upload result */}
        <AnimatePresence>
          {uploadResult && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-6 overflow-hidden"
            >
              {uploadResult.error ? (
                <div className="flex items-center justify-between gap-2 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 p-4 rounded-xl sm:rounded-2xl text-sm font-medium">
                  <div className="flex items-center gap-2">
                    <IconAlertCircle size={16} /> {uploadResult.error}
                  </div>
                  <button onClick={() => setUploadResult(null)} className="text-red-400 hover:text-red-600 dark:text-red-400 cursor-pointer">
                    <IconX size={14} />
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/40 p-4 rounded-xl sm:rounded-2xl text-sm font-medium">
                  <div className="flex items-center gap-2">
                    <IconCircleCheck size={16} />
                    {uploadResult.imported} voter{uploadResult.imported !== 1 ? "s" : ""} imported
                    {(uploadResult.duplicates ?? 0) > 0 && ` (${uploadResult.duplicates} duplicate${uploadResult.duplicates !== 1 ? "s" : ""} merged)`}
                    {(uploadResult.skipped ?? 0) > 0 && ` (${uploadResult.skipped} skipped, missing name or email)`}
                  </div>
                  <button onClick={() => setUploadResult(null)} className="text-green-400 hover:text-green-600 cursor-pointer">
                    <IconX size={14} />
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Add Voter Form */}
        <AnimatePresence>
          {showAdd && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-8 overflow-hidden"
            >
              <div className="bg-white dark:bg-[#131326] p-5 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm">
                <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-widest mb-4 flex items-center gap-2">
                  <IconUserPlus size={14} className="text-blue-500" /> Add New Voter
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Name *</label>
                    <input
                      type="text"
                      value={newVoter.name}
                      onChange={(e) => setNewVoter({ ...newVoter, name: e.target.value })}
                      placeholder="Full name"
                      className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Matric Number (Optional)</label>
                    <input
                      type="text"
                      value={newVoter.matric_number}
                      onChange={(e) => setNewVoter({ ...newVoter, matric_number: e.target.value })}
                      placeholder="e.g. U2020/1234"
                      className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Email *</label>
                    <input
                      type="email"
                      value={newVoter.email}
                      onChange={(e) => setNewVoter({ ...newVoter, email: e.target.value })}
                      placeholder="email@example.com"
                      className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Level</label>
                    <input
                      type="text"
                      value={newVoter.level}
                      onChange={(e) => setNewVoter({ ...newVoter, level: e.target.value })}
                      placeholder="e.g. 300"
                      className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Department</label>
                    <input
                      type="text"
                      value={newVoter.department}
                      onChange={(e) => setNewVoter({ ...newVoter, department: e.target.value })}
                      placeholder="Optional"
                      className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Constituency</label>
                    <input
                      type="text"
                      value={newVoter.constituency}
                      onChange={(e) => setNewVoter({ ...newVoter, constituency: e.target.value })}
                      placeholder="e.g. A1, B2"
                      className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-transparent bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                    />
                  </div>
                </div>

                {addError && (
                  <div className="flex items-center gap-2 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 p-3 rounded-xl text-sm font-medium mt-4">
                    <IconAlertCircle size={14} /> {addError}
                  </div>
                )}

                <div className="flex gap-3 justify-end mt-6">
                  <button
                    onClick={() => { setShowAdd(false); setAddError(""); }}
                    className="px-5 py-2.5 rounded-xl text-sm font-bold text-gray-500 hover:bg-gray-50 dark:hover:bg-white/5 dark:bg-[#1a1a32] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleAddVoter}
                    disabled={!newVoter.name.trim() || !newVoter.email.trim() || addingVoter}
                    className="flex items-center gap-2 bg-blue-600 text-white px-6 py-2.5 rounded-xl font-bold text-sm hover:bg-blue-700 disabled:opacity-50 transition-all cursor-pointer"
                  >
                    {addingVoter ? <IconLoader2 size={16} className="animate-spin" /> : <IconPlus size={16} />}
                    Add Voter
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Search + Filters + Bulk Actions */}
        <div className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm overflow-hidden">
          <div className="p-4 sm:p-6 pb-0">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 mb-4">
              {/* Search */}
              <div className="relative flex-1 w-full">
                <IconSearch size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-300" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name, matric, or email..."
                  className="w-full pl-11 pr-10 py-3 rounded-xl border border-gray-200 dark:border-gray-800 text-sm font-medium focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                />
                {search && (
                  <button onClick={() => setSearch("")} className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-300 hover:text-gray-500 cursor-pointer">
                    <IconX size={14} />
                  </button>
                )}
              </div>

              {/* Filter toggle */}
              <button
                onClick={() => setShowFilters(!showFilters)}
                className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-bold transition-all cursor-pointer ${
                  showFilters || levelFilter || constituencyFilter ? "bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400" : "text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5 dark:bg-[#1a1a32] hover:text-gray-600 dark:text-gray-400"
                }`}
              >
                <IconFilter size={14} /> Filter
                {(levelFilter || constituencyFilter) && (
                  <span className="text-[10px] bg-blue-600 text-white px-2 py-0.5 rounded-full">
                    {(levelFilter ? 1 : 0) + (constituencyFilter ? 1 : 0)}
                  </span>
                )}
              </button>

              {/* Bulk actions */}
              {selectedIds.size > 0 && (
                <button
                  onClick={handleBulkDelete}
                  disabled={bulkDeleting}
                  className="flex items-center gap-2 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 px-5 py-3 rounded-xl font-bold text-sm hover:bg-red-100 transition-colors cursor-pointer"
                >
                  {bulkDeleting ? <IconLoader2 size={14} className="animate-spin" /> : <IconTrash size={14} />}
                  Delete {selectedIds.size} selected
                </button>
              )}
            </div>

            {/* Filter row */}
            <AnimatePresence>
              {showFilters && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mb-4"
                >
                  <div className="flex flex-wrap items-center gap-3 p-4 bg-gray-50 dark:bg-[#1a1a32] rounded-xl">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Level</label>
                    <CustomDropdown
                      value={levelFilter}
                      onChange={(val) => setLevelFilter(String(val))}
                      options={[
                        { value: "", label: "All Levels" },
                        ...uniqueLevels.map((lvl) => ({ value: lvl, label: lvl })),
                      ]}
                      className="min-w-[140px]"
                      buttonClassName="rounded-xl py-2 px-3.5 text-xs"
                    />
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest sm:ml-2">Constituency</label>
                    <CustomDropdown
                      value={constituencyFilter}
                      onChange={(val) => setConstituencyFilter(String(val))}
                      options={[
                        { value: "", label: "All Constituencies" },
                        ...uniqueConstituencies.map((c) => ({ value: c, label: c })),
                      ]}
                      className="min-w-[165px]"
                      buttonClassName="rounded-xl py-2 px-3.5 text-xs"
                    />
                    {(levelFilter || constituencyFilter) && (
                      <button onClick={() => { setLevelFilter(""); setConstituencyFilter(""); }} className="text-xs font-bold text-red-500 hover:text-red-600 dark:text-red-400 cursor-pointer">
                        Clear
                      </button>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <p className="text-[11px] text-gray-400 mb-4 flex items-center gap-1.5">
              <IconFileSpreadsheet size={12} />
              Excel columns: name, email (required); matric, level, department, constituency (optional)
            </p>
          </div>

          {/* Voters table */}
          {loading ? (
            <div className="flex justify-center py-20">
              <IconLoader2 className="animate-spin text-blue-600 dark:text-blue-400" size={32} />
            </div>
          ) : voters.length === 0 ? (
            <div className="text-center py-24 px-6">
              <IconUsers size={48} className="mx-auto text-gray-200 mb-4" />
              <p className="text-gray-400 font-bold">
                {search || levelFilter ? "No voters match your search" : "No voters yet"}
              </p>
              <p className="text-gray-300 text-sm mt-1">
                {search || levelFilter
                  ? "Try adjusting your search or filters."
                  : "Upload an Excel file or add voters manually to get started."}
              </p>
            </div>
          ) : (
            <div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-t border-b border-gray-100 dark:border-transparent">
                      <th className="px-4 sm:px-6 py-3 w-10">
                        <button
                          type="button"
                          onClick={toggleSelectAll}
                          className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-all cursor-pointer ${
                            isAllCurrentPageSelected
                              ? "bg-blue-600 border-blue-600"
                              : "border-gray-300 hover:border-blue-400"
                          }`}
                          title={isAllCurrentPageSelected ? "Deselect page" : "Select page"}
                        >
                          {isAllCurrentPageSelected && <IconCheck size={12} className="text-white stroke-[3]" />}
                        </button>
                      </th>
                      <th className="text-left px-4 sm:px-6 py-3 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Name</th>
                      <th className="text-left px-4 sm:px-6 py-3 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Matric</th>
                      <th className="text-left px-4 sm:px-6 py-3 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Email</th>
                      <th className="text-left px-4 sm:px-6 py-3 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Level</th>
                      <th className="text-left px-4 sm:px-6 py-3 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Dept</th>
                      <th className="text-left px-4 sm:px-6 py-3 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Constituency</th>
                      <th className="px-4 sm:px-6 py-3 text-[10px] font-black text-gray-400 uppercase tracking-widest text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedVoters.map((voter) => (
                      <tr key={voter.id} className="border-b border-gray-50 hover:bg-gray-50 dark:hover:bg-white/5 dark:bg-[#1a1a32] transition-colors group">
                        {/* Checkbox */}
                        <td className="px-4 sm:px-6 py-3.5">
                          <button
                            type="button"
                            onClick={() => toggleSelect(voter.id)}
                            className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-all cursor-pointer ${
                              selectedIds.has(voter.id) ? "bg-blue-600 border-blue-600" : "border-gray-300 hover:border-blue-400"
                            }`}
                          >
                            {selectedIds.has(voter.id) && <IconCheck size={12} className="text-white stroke-[3]" />}
                          </button>
                        </td>

                        {editingId === voter.id ? (
                          <>
                            <td className="px-4 sm:px-6 py-2">
                              <input
                                type="text"
                                value={editData.name}
                                onChange={(e) => setEditData({ ...editData, name: e.target.value })}
                                className="w-full min-w-[140px] px-3 py-1.5 rounded-lg bg-gray-50 dark:bg-[#1a1a32] border border-blue-400 dark:border-blue-500/60 text-gray-900 dark:text-white text-sm font-medium outline-none focus:ring-1 focus:ring-blue-500"
                              />
                            </td>
                            <td className="px-4 sm:px-6 py-2">
                              <input
                                type="text"
                                value={editData.matric_number}
                                onChange={(e) => setEditData({ ...editData, matric_number: e.target.value })}
                                className="w-full min-w-[110px] px-3 py-1.5 rounded-lg bg-gray-50 dark:bg-[#1a1a32] border border-blue-400 dark:border-blue-500/60 text-gray-900 dark:text-white text-sm font-medium outline-none focus:ring-1 focus:ring-blue-500"
                              />
                            </td>
                            <td className="px-4 sm:px-6 py-2">
                              <input
                                type="email"
                                value={editData.email}
                                onChange={(e) => setEditData({ ...editData, email: e.target.value })}
                                className="w-full min-w-[170px] px-3 py-1.5 rounded-lg bg-gray-50 dark:bg-[#1a1a32] border border-blue-400 dark:border-blue-500/60 text-gray-900 dark:text-white text-sm font-medium outline-none focus:ring-1 focus:ring-blue-500"
                              />
                            </td>
                            <td className="px-4 sm:px-6 py-2">
                              <input
                                type="text"
                                value={editData.level}
                                onChange={(e) => setEditData({ ...editData, level: e.target.value })}
                                className="w-20 px-3 py-1.5 rounded-lg bg-gray-50 dark:bg-[#1a1a32] border border-blue-400 dark:border-blue-500/60 text-gray-900 dark:text-white text-sm font-medium outline-none focus:ring-1 focus:ring-blue-500"
                              />
                            </td>
                            <td className="px-4 sm:px-6 py-2">
                              <input
                                type="text"
                                value={editData.department}
                                onChange={(e) => setEditData({ ...editData, department: e.target.value })}
                                className="w-28 px-3 py-1.5 rounded-lg bg-gray-50 dark:bg-[#1a1a32] border border-blue-400 dark:border-blue-500/60 text-gray-900 dark:text-white text-sm font-medium outline-none focus:ring-1 focus:ring-blue-500"
                              />
                            </td>
                            <td className="px-4 sm:px-6 py-2">
                              <input
                                type="text"
                                value={editData.constituency}
                                onChange={(e) => setEditData({ ...editData, constituency: e.target.value })}
                                placeholder="e.g. A1"
                                className="w-24 px-3 py-1.5 rounded-lg bg-gray-50 dark:bg-[#1a1a32] border border-blue-400 dark:border-blue-500/60 text-gray-900 dark:text-white text-sm font-medium outline-none focus:ring-1 focus:ring-blue-500"
                              />
                            </td>
                            <td className="px-4 sm:px-6 py-2">
                              {editError && (
                                <p className="text-[11px] font-semibold text-red-600 dark:text-red-400 mb-2 text-right">{editError}</p>
                              )}
                              <div className="flex items-center gap-1.5 justify-end">
                                <button
                                  type="button"
                                  onClick={handleEditSave}
                                  disabled={editSaving}
                                  className="p-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-all cursor-pointer"
                                >
                                  {editSaving ? <IconLoader2 size={14} className="animate-spin" /> : <IconCheck size={14} />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => { setEditingId(null); setEditError(""); }}
                                  className="p-2 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5 transition-all cursor-pointer"
                                >
                                  <IconX size={14} />
                                </button>
                              </div>
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="px-4 sm:px-6 py-3.5 font-bold text-gray-900 dark:text-white whitespace-nowrap">{voter.name}</td>
                            <td className="px-4 sm:px-6 py-3.5 font-medium text-gray-600 dark:text-gray-300 whitespace-nowrap">{voter.matric_number || ""}</td>
                            <td className="px-4 sm:px-6 py-3.5 font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">{voter.email}</td>
                            <td className="px-4 sm:px-6 py-3.5 font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">{voter.level || ""}</td>
                            <td className="px-4 sm:px-6 py-3.5 font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">{voter.department || ""}</td>
                            <td className="px-4 sm:px-6 py-3.5 font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">{voter.constituency || ""}</td>
                            <td className="px-4 sm:px-6 py-3.5 whitespace-nowrap">
                              <div className="flex items-center gap-1 justify-end">
                                <button
                                  type="button"
                                  onClick={() => startEdit(voter)}
                                  className="p-2 rounded-lg text-gray-400 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-all cursor-pointer"
                                  title="Edit"
                                >
                                  <IconPencil size={14} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSingle(voter.id)}
                                  className="p-2 rounded-lg text-gray-400 hover:text-red-700 hover:bg-red-50 dark:bg-red-950/40 transition-all cursor-pointer"
                                  title="Delete"
                                >
                                  <IconTrash size={14} />
                                </button>
                              </div>
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination footer */}
              <div className="px-4 sm:px-6 py-4 border-t border-gray-100 dark:border-transparent flex flex-col sm:flex-row items-center justify-between gap-4">
                {/* Left: Info & Per Page selector */}
                <div className="flex flex-wrap items-center gap-3 sm:gap-6 text-xs text-gray-500">
                  <span>
                    Showing <span className="font-bold text-gray-900 dark:text-white">{showingStart}</span> to{" "}
                    <span className="font-bold text-gray-900 dark:text-white">{showingEnd}</span> of{" "}
                    <span className="font-bold text-gray-900 dark:text-white">{voters.length.toLocaleString()}</span> voters
                    {total > voters.length && ` (filtered from ${total.toLocaleString()})`}
                  </span>

                  <div className="flex items-center gap-2 border-l border-gray-100 dark:border-transparent pl-3 sm:pl-4">
                    <span className="text-[10px] font-black uppercase tracking-wider text-gray-400">Per page:</span>
                    <div className="flex items-center gap-1">
                      {[25, 50, 100, 250].map((size) => (
                        <button
                          key={size}
                          type="button"
                          onClick={() => setItemsPerPage(size)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-black transition-colors cursor-pointer ${
                            itemsPerPage === size
                              ? "bg-gray-950 text-white"
                              : "bg-gray-50 dark:bg-[#1a1a32] text-gray-500 hover:bg-gray-100 dark:bg-gray-800"
                          }`}
                        >
                          {size}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right: Page Navigation Buttons */}
                {totalPages > 1 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      disabled={safeCurrentPage === 1}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-[#1a1a32] hover:bg-gray-100 dark:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <IconChevronLeft size={14} />
                      Previous
                    </button>

                    <div className="flex items-center gap-1">
                      {paginationRange.map((page, idx) => {
                        if (page === "...") {
                          return (
                            <span key={`ellipsis-${idx}`} className="px-2 text-xs font-bold text-gray-300">
                              ...
                            </span>
                          );
                        }
                        const isCurrent = page === safeCurrentPage;
                        return (
                          <button
                            key={`page-${page}`}
                            type="button"
                            onClick={() => setCurrentPage(page as number)}
                            className={`min-w-[32px] h-8 px-2 rounded-xl text-xs font-black transition-colors cursor-pointer ${
                              isCurrent
                                ? "bg-gray-950 text-white"
                                : "bg-gray-50 dark:bg-[#1a1a32] text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:bg-gray-800"
                            }`}
                          >
                            {page}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      disabled={safeCurrentPage >= totalPages}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-[#1a1a32] hover:bg-gray-100 dark:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      Next
                      <IconChevronRight size={14} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}

"use client";

import { useState, useEffect } from "react";
import { showConfirm } from "@/components/CustomDialog";
import { motion, AnimatePresence } from "framer-motion";
import {
  IconPlus,
  IconSearch,
  IconEdit,
  IconTrash,
  IconLoader2,
  IconDeviceGamepad2,
  IconPlayerPlay,
  IconTrophy,
  IconDownload,
  IconHistory,
  IconX,
  IconUsers,
  IconCalendar,
  IconMedal,
} from "@tabler/icons-react";
import Link from "next/link";
import ShowdownCharacter from "@/components/ShowdownCharacter";

interface Quiz {
  id: string;
  title: string;
  description: string;
  category: string;
  question_count: number;
  times_played?: number;
  last_played_at?: string | null;
  created_at: string;
}

interface PlayerRecord {
  rank: number;
  nickname: string;
  score: number;
  streak?: number;
  avatarType?: string;
  avatarColor?: string;
}

interface GameSession {
  id: string;
  quiz_id: string | null;
  quiz_title: string;
  pin: string;
  total_players: number;
  top_three: PlayerRecord[];
  players_leaderboard?: PlayerRecord[];
  hosted_at: string;
}

export default function ShowdownAdminPage() {
  const [activeTab, setActiveTab] = useState<"quizzes" | "sessions">("quizzes");
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [sessions, setSessions] = useState<GameSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");

  // Selected session modal
  const [selectedSession, setSelectedSession] = useState<GameSession | null>(null);

  useEffect(() => {
    fetchQuizzes();
  }, []);

  useEffect(() => {
    if (activeTab === "sessions") {
      fetchSessions();
    }
  }, [activeTab]);

  const fetchQuizzes = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/showdown");
      if (res.ok) {
        const data = await res.json();
        setQuizzes(Array.isArray(data) ? data : []);
      }
    } catch {
      setQuizzes([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchSessions = async () => {
    try {
      setLoadingSessions(true);
      const res = await fetch("/api/showdown/history");
      if (res.ok) {
        const data = await res.json();
        setSessions(Array.isArray(data) ? data : []);
      }
    } catch {
      setSessions([]);
    } finally {
      setLoadingSessions(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!(await showConfirm("Are you sure you want to delete this quiz? All questions will be removed."))) return;
    try {
      const res = await fetch(`/api/showdown/${id}`, { method: "DELETE" });
      if (res.ok) {
        setQuizzes((prev) => prev.filter((q) => q.id !== id));
      }
    } catch {
      console.error("Failed to delete quiz");
    }
  };

  const categories = ["All", ...Array.from(new Set(quizzes.map((q) => q.category).filter(Boolean)))];

  const filteredQuizzes = quizzes.filter((q) => {
    const matchesSearch =
      !search ||
      q.title.toLowerCase().includes(search.toLowerCase()) ||
      q.description.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = categoryFilter === "All" || q.category === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  const filteredSessions = sessions.filter((s) => {
    return (
      !search ||
      s.quiz_title.toLowerCase().includes(search.toLowerCase()) ||
      s.pin.includes(search) ||
      (s.top_three || []).some((p) => p.nickname.toLowerCase().includes(search.toLowerCase()))
    );
  });

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "Never";
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
    } catch {
      return "Recent";
    }
  };

  const totalQuestions = quizzes.reduce((acc, q) => acc + (q.question_count || 0), 0);
  const totalPlays = quizzes.reduce((acc, q) => acc + (q.times_played || 0), 0);

  // CSV Export for a single session
  const downloadSessionCSV = (session: GameSession) => {
    const list = session.players_leaderboard && session.players_leaderboard.length > 0
      ? session.players_leaderboard
      : session.top_three || [];

    const headers = ["Rank", "Nickname", "Score (pts)", "Streak", "Game PIN", "Quiz Title", "Date Hosted"];
    const rows = list.map((p, idx) => [
      p.rank || idx + 1,
      `"${(p.nickname || "").replace(/"/g, '""')}"`,
      p.score || 0,
      p.streak || 0,
      session.pin,
      `"${(session.quiz_title || "").replace(/"/g, '""')}"`,
      `"${formatDate(session.hosted_at)}"`,
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `showdown_results_${session.pin}_${new Date(session.hosted_at).toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="p-4 sm:p-6 lg:p-12">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-7xl mx-auto"
      >
        {/* Top Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6 sm:mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-black uppercase tracking-widest text-blue-600 dark:text-blue-400">
                Live Arena
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-gray-950 tracking-tight">
              Showdown Competitions
            </h1>
            <p className="text-xs text-gray-400 font-medium mt-1">
              Create, host live trivia battles, review attendee scores, and export session results.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/showdown/new"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-6 py-3.5 rounded-2xl transition-colors shrink-0"
            >
              <IconPlus size={16} />
              Create Quiz
            </Link>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mb-6 sm:mb-8">
          <div className="p-4 sm:p-6 rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131326] border border-gray-50">
            <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
              Total Quizzes
            </p>
            <p className="text-xl sm:text-2xl font-black text-gray-950">{quizzes.length}</p>
          </div>
          <div className="p-4 sm:p-6 rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131326] border border-gray-50">
            <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
              Total Questions
            </p>
            <p className="text-xl sm:text-2xl font-black text-gray-950">{totalQuestions}</p>
          </div>
          <div className="p-4 sm:p-6 rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131326] border border-gray-50">
            <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
              Total Games
            </p>
            <p className="text-xl sm:text-2xl font-black text-blue-600 dark:text-blue-400">{totalPlays}</p>
          </div>
          <div className="p-4 sm:p-6 rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131326] border border-gray-50">
            <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
              Platform Status
            </p>
            <p className="text-xl sm:text-2xl font-black text-green-600">Active</p>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-2 border-b border-gray-100 dark:border-transparent pb-4 mb-6 overflow-x-auto">
          <button
            onClick={() => setActiveTab("quizzes")}
            className={`flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-2xl text-xs font-bold transition-all cursor-pointer shrink-0 ${activeTab === "quizzes"
              ? "bg-gray-950 text-white shadow-sm"
              : "bg-white dark:bg-[#131326] dark:bg-[#16162a] text-gray-500 dark:text-gray-300 hover:text-gray-900 dark:text-white dark:hover:text-white border border-gray-100 dark:border-transparent hover:bg-gray-50 dark:hover:bg-white/5 dark:bg-[#1a1a32] dark:hover:bg-[#1f1f38]"
              }`}
          >
            <IconDeviceGamepad2 size={16} />
            Quizzes & Library ({quizzes.length})
          </button>
          <button
            onClick={() => setActiveTab("sessions")}
            className={`flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-2xl text-xs font-bold transition-all cursor-pointer shrink-0 ${activeTab === "sessions"
              ? "bg-gray-950 text-white shadow-sm"
              : "bg-white dark:bg-[#131326] dark:bg-[#16162a] text-gray-500 dark:text-gray-300 hover:text-gray-900 dark:text-white dark:hover:text-white border border-gray-100 dark:border-transparent hover:bg-gray-50 dark:hover:bg-white/5 dark:bg-[#1a1a32] dark:hover:bg-[#1f1f38]"
              }`}
          >
            <IconHistory size={16} />
            Game Results & History
          </button>
        </div>

        {/* 1. QUIZZES VIEW */}
        {activeTab === "quizzes" && (
          <>
            {/* Search & Category Filter */}
            <div className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-3xl border border-gray-50 p-3 sm:p-4 mb-6 flex flex-col md:flex-row items-center justify-between gap-3 sm:gap-4">
              <div className="relative w-full md:w-96">
                <IconSearch
                  size={18}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-300 pointer-events-none"
                />
                <input
                  type="text"
                  placeholder="Search quizzes by title or topic..."
                  className="w-full bg-gray-50 dark:bg-[#1a1a32] border-none rounded-2xl pl-11 pr-4 py-3 text-xs font-bold text-gray-900 dark:text-white placeholder-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500/10"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${categoryFilter === cat
                      ? "bg-gray-950 text-white"
                      : "bg-gray-50 dark:bg-[#1a1a32] text-gray-500 hover:bg-gray-100 dark:bg-gray-800"
                      }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Quizzes Table */}
            {loading ? (
              <div className="p-16 flex items-center justify-center bg-white dark:bg-[#131326] rounded-3xl border border-gray-50 min-h-[300px]">
                <IconLoader2 className="animate-spin text-blue-600 dark:text-blue-400" size={28} />
              </div>
            ) : filteredQuizzes.length === 0 ? (
              <div className="text-center py-16 sm:py-20 bg-white dark:bg-[#131326] rounded-3xl border border-gray-50 p-6 sm:p-8">
                <div className="w-14 h-14 rounded-2xl bg-gray-50 dark:bg-[#1a1a32] flex items-center justify-center text-gray-300 mx-auto mb-4">
                  <IconDeviceGamepad2 size={28} />
                </div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white mb-1">No quizzes found</h3>
                <p className="text-xs text-gray-400 font-medium mb-6">
                  {search ? "No quizzes match your search." : "Get started by creating your first Showdown quiz."}
                </p>
                <Link
                  href="/showdown/new"
                  className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-5 py-2.5 rounded-xl transition-colors"
                >
                  <IconPlus size={14} />
                  Create Quiz
                </Link>
              </div>
            ) : (
              <div className="bg-white dark:bg-[#131326] rounded-3xl border border-gray-50 overflow-hidden">
                <div className="overflow-x-auto w-full">
                  <table className="w-full text-left border-collapse whitespace-nowrap min-w-[700px]">
                    <thead>
                      <tr className="border-b border-gray-50 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">
                        <th className="px-4 sm:px-6 py-4 sm:py-5 whitespace-nowrap">Quiz Title</th>
                        <th className="px-4 sm:px-6 py-4 sm:py-5 whitespace-nowrap">Category</th>
                        <th className="px-4 sm:px-6 py-4 sm:py-5 whitespace-nowrap">Questions</th>
                        <th className="px-4 sm:px-6 py-4 sm:py-5 whitespace-nowrap">Times Played</th>
                        <th className="px-4 sm:px-6 py-4 sm:py-5 whitespace-nowrap">Created</th>
                        <th className="px-4 sm:px-6 py-4 sm:py-5 text-right whitespace-nowrap">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50 dark:divide-transparent">
                      {filteredQuizzes.map((quiz) => (
                        <tr key={quiz.id} className="hover:bg-gray-50 dark:hover:bg-white/5 dark:bg-[#1a1a32]/50 transition-colors whitespace-nowrap">
                          <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap">
                            <div className="font-bold text-gray-950 text-sm whitespace-nowrap">{quiz.title}</div>
                            {quiz.description && (
                              <div className="text-xs text-gray-400 font-medium whitespace-nowrap truncate max-w-sm mt-0.5">
                                {quiz.description}
                              </div>
                            )}
                          </td>
                          <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 bg-gray-50 dark:bg-[#1a1a32] border border-gray-100 dark:border-transparent rounded-lg px-2.5 py-1 whitespace-nowrap">
                              {quiz.category || "General"}
                            </span>
                          </td>
                          <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap">
                            <span className="text-xs font-bold text-gray-700 dark:text-gray-300 whitespace-nowrap">
                              {quiz.question_count} {quiz.question_count === 1 ? "question" : "questions"}
                            </span>
                          </td>
                          <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap">
                            <div className="flex items-center gap-1.5 whitespace-nowrap">
                              <span className="text-xs font-black text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 border border-blue-100 rounded-lg px-2.5 py-1 whitespace-nowrap">
                                {quiz.times_played || 0} {quiz.times_played === 1 ? "play" : "plays"}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 sm:px-6 py-3.5 sm:py-4 text-xs font-medium text-gray-400 whitespace-nowrap">
                            {formatDate(quiz.created_at)}
                          </td>
                          <td className="px-4 sm:px-6 py-3.5 sm:py-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                              <Link
                                href={`/showdown/${quiz.id}/host`}
                                className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-3.5 sm:px-4 py-2 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <IconPlayerPlay size={14} />
                                Host Live
                              </Link>
                              <Link
                                href={`/showdown/${quiz.id}/edit`}
                                className="p-2 rounded-xl text-gray-400 hover:text-gray-900 dark:text-white hover:bg-gray-100 dark:bg-gray-800 transition-colors cursor-pointer"
                                title="Edit Quiz"
                              >
                                <IconEdit size={16} />
                              </Link>
                              <button
                                onClick={() => handleDelete(quiz.id)}
                                className="p-2 rounded-xl text-gray-400 hover:text-red-600 dark:text-red-400 hover:bg-red-50 dark:bg-red-950/40 transition-colors cursor-pointer"
                                title="Delete Quiz"
                              >
                                <IconTrash size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}

        {/* 2. GAME SESSIONS & RESULTS VIEW */}
        {activeTab === "sessions" && (
          <>
            {/* Search Bar */}
            <div className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-3xl border border-gray-50 p-3 sm:p-4 mb-6 flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4">
              <div className="relative w-full md:w-96">
                <IconSearch
                  size={18}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-300 pointer-events-none"
                />
                <input
                  type="text"
                  placeholder="Search by quiz name, PIN, or winner..."
                  className="w-full bg-gray-50 dark:bg-[#1a1a32] border-none rounded-2xl pl-11 pr-4 py-3 text-xs font-bold text-gray-900 dark:text-white placeholder-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500/10"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <span className="text-xs font-bold text-gray-400 hidden sm:inline whitespace-nowrap">
                {filteredSessions.length} {filteredSessions.length === 1 ? "Session" : "Sessions"} Recorded
              </span>
            </div>

            {loadingSessions ? (
              <div className="p-16 flex items-center justify-center bg-white dark:bg-[#131326] rounded-3xl border border-gray-50 min-h-[300px]">
                <IconLoader2 className="animate-spin text-blue-600 dark:text-blue-400" size={28} />
              </div>
            ) : filteredSessions.length === 0 ? (
              <div className="text-center py-16 sm:py-20 bg-white dark:bg-[#131326] rounded-3xl border border-gray-50 p-6 sm:p-8">
                <div className="w-14 h-14 rounded-2xl bg-gray-50 dark:bg-[#1a1a32] flex items-center justify-center text-gray-300 mx-auto mb-4">
                  <IconTrophy size={28} />
                </div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white mb-1">No game sessions recorded yet</h3>
                <p className="text-xs text-gray-400 font-medium mb-6">
                  When you host a Showdown quiz and complete the podium round, the results and attendee leaderboard will automatically appear here.
                </p>
                <button
                  onClick={() => setActiveTab("quizzes")}
                  className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-5 py-2.5 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <IconPlayerPlay size={14} />
                  Host a Quiz
                </button>
              </div>
            ) : (
              <div className="bg-white dark:bg-[#131326] rounded-3xl border border-gray-50 overflow-hidden">
                <div className="overflow-x-auto w-full">
                  <table className="w-full text-left border-collapse whitespace-nowrap min-w-[700px]">
                    <thead>
                      <tr className="border-b border-gray-50 text-[10px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">
                        <th className="px-4 sm:px-6 py-4 sm:py-5 whitespace-nowrap">Date & Time</th>
                        <th className="px-4 sm:px-6 py-4 sm:py-5 whitespace-nowrap">Quiz Title</th>
                        <th className="px-4 sm:px-6 py-4 sm:py-5 whitespace-nowrap">PIN</th>
                        <th className="px-4 sm:px-6 py-4 sm:py-5 whitespace-nowrap">Attendees</th>
                        <th className="px-4 sm:px-6 py-4 sm:py-5 whitespace-nowrap">1st Place Winner</th>
                        <th className="px-4 sm:px-6 py-4 sm:py-5 text-right whitespace-nowrap">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50 dark:divide-transparent">
                      {filteredSessions.map((session) => {
                        const winner = session.top_three?.[0];
                        return (
                          <tr key={session.id} className="hover:bg-gray-50 dark:hover:bg-white/5 dark:bg-[#1a1a32]/50 transition-colors whitespace-nowrap">
                            <td className="px-4 sm:px-6 py-3.5 sm:py-4 text-xs font-medium text-gray-500 whitespace-nowrap">
                              <div className="flex items-center gap-1.5 whitespace-nowrap">
                                <IconCalendar size={14} className="text-gray-400" />
                                <span>{formatDate(session.hosted_at)}</span>
                              </div>
                            </td>
                            <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap">
                              <div className="font-bold text-gray-950 text-sm whitespace-nowrap">{session.quiz_title}</div>
                            </td>
                            <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap">
                              <span className="font-mono text-xs font-black text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 border border-blue-100 rounded-lg px-2.5 py-1 whitespace-nowrap">
                                {session.pin}
                              </span>
                            </td>
                            <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap">
                              <div className="flex items-center gap-1 text-xs font-bold text-gray-700 dark:text-gray-300 whitespace-nowrap">
                                <IconUsers size={14} className="text-gray-400" />
                                <span>{session.total_players} players</span>
                              </div>
                            </td>
                            <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap">
                              {winner ? (
                                <div className="flex items-center gap-2 whitespace-nowrap">
                                  <div className="w-6 h-6 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-600 border border-amber-200 flex items-center justify-center shrink-0">
                                    <IconMedal size={14} />
                                  </div>
                                  <div className="text-xs font-bold text-gray-900 dark:text-white whitespace-nowrap">
                                    {winner.nickname}{" "}
                                    <span className="font-mono text-[10px] text-gray-400 font-semibold whitespace-nowrap">
                                      ({winner.score.toLocaleString()} pts)
                                    </span>
                                  </div>
                                </div>
                              ) : (
                                <span className="text-xs text-gray-400 whitespace-nowrap">-</span>
                              )}
                            </td>
                            <td className="px-4 sm:px-6 py-3.5 sm:py-4 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                                <button
                                  onClick={() => setSelectedSession(session)}
                                  className="inline-flex items-center gap-1.5 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 text-gray-800 text-xs font-bold px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <span>View Leaderboard</span>
                                </button>
                                <button
                                  onClick={() => downloadSessionCSV(session)}
                                  className="inline-flex items-center gap-1.5 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 text-blue-700 border border-blue-100 text-xs font-bold px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                                  title="Download CSV"
                                >
                                  <IconDownload size={14} />
                                  <span>CSV</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}

        {/* 3. SESSION LEADERBOARD DETAIL MODAL */}
        <AnimatePresence>
          {selectedSession && (
            <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="w-full max-w-2xl bg-white dark:bg-[#131326] rounded-2xl sm:rounded-3xl border border-gray-100 dark:border-transparent shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
              >
                {/* Modal Header */}
                <div className="p-4 sm:p-6 border-b border-gray-100 dark:border-transparent flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F8FAFF]">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[10px] font-black uppercase tracking-widest text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 border border-blue-100 rounded-full px-2.5 py-0.5">
                        PIN: {selectedSession.pin}
                      </span>
                      <span className="text-xs text-gray-400 font-medium">
                        {formatDate(selectedSession.hosted_at)}
                      </span>
                    </div>
                    <h3 className="text-base sm:text-lg font-black text-gray-950">
                      {selectedSession.quiz_title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <button
                      onClick={() => downloadSessionCSV(selectedSession)}
                      className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-3.5 sm:px-4 py-2 rounded-xl transition-colors cursor-pointer"
                    >
                      <IconDownload size={14} />
                      <span>Export CSV</span>
                    </button>
                    <button
                      onClick={() => setSelectedSession(null)}
                      className="p-2 text-gray-400 hover:text-gray-900 dark:text-white rounded-xl hover:bg-gray-100 dark:bg-gray-800 transition-colors cursor-pointer"
                    >
                      <IconX size={18} />
                    </button>
                  </div>
                </div>

                {/* Top 3 Podium Cards */}
                <div className="p-3 sm:p-6 border-b border-gray-100 dark:border-transparent grid grid-cols-3 gap-2 sm:gap-3 bg-white dark:bg-[#131326]">
                  {/* 2nd */}
                  <div className="p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-100 dark:border-transparent text-center flex flex-col items-center">
                    <span className="text-[9px] sm:text-[10px] font-black uppercase text-gray-400 mb-0.5 sm:mb-1">2nd</span>
                    <span className="text-xs font-black text-gray-900 dark:text-white truncate max-w-full">
                      {selectedSession.top_three?.[1]?.nickname || "-"}
                    </span>
                    <span className="text-[10px] sm:text-[11px] font-mono font-bold text-gray-500 mt-0.5 sm:mt-1">
                      {selectedSession.top_three?.[1]?.score?.toLocaleString() || 0} pts
                    </span>
                  </div>

                  {/* 1st */}
                  <div className="p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl bg-blue-50 dark:bg-blue-950/40/70 border border-blue-100 text-center flex flex-col items-center">
                    <span className="text-[9px] sm:text-[10px] font-black uppercase text-blue-600 dark:text-blue-400 mb-0.5 sm:mb-1">1st Winner</span>
                    <span className="text-xs font-black text-blue-700 truncate max-w-full">
                      {selectedSession.top_three?.[0]?.nickname || "-"}
                    </span>
                    <span className="text-[10px] sm:text-[11px] font-mono font-black text-blue-600 dark:text-blue-400 mt-0.5 sm:mt-1">
                      {selectedSession.top_three?.[0]?.score?.toLocaleString() || 0} pts
                    </span>
                  </div>

                  {/* 3rd */}
                  <div className="p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-100 dark:border-transparent text-center flex flex-col items-center">
                    <span className="text-[9px] sm:text-[10px] font-black uppercase text-gray-400 mb-0.5 sm:mb-1">3rd</span>
                    <span className="text-xs font-black text-gray-900 dark:text-white truncate max-w-full">
                      {selectedSession.top_three?.[2]?.nickname || "-"}
                    </span>
                    <span className="text-[10px] sm:text-[11px] font-mono font-bold text-gray-500 mt-0.5 sm:mt-1">
                      {selectedSession.top_three?.[2]?.score?.toLocaleString() || 0} pts
                    </span>
                  </div>
                </div>

                {/* Attendee Rankings Table */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6">
                  <h4 className="text-xs font-black uppercase tracking-wider text-gray-400 mb-3">
                    Full Scoreboard ({selectedSession.players_leaderboard?.length || selectedSession.top_three?.length || 0} Attendees)
                  </h4>
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-gray-100 dark:border-transparent text-[10px] font-black uppercase tracking-widest text-gray-400">
                        <th className="pb-3 w-16">Rank</th>
                        <th className="pb-3">Player</th>
                        <th className="pb-3 text-center">Streak</th>
                        <th className="pb-3 text-right">Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50 dark:divide-transparent">
                      {((selectedSession.players_leaderboard && selectedSession.players_leaderboard.length > 0)
                        ? selectedSession.players_leaderboard
                        : selectedSession.top_three || []
                      ).map((player, idx) => {
                        const isTop = idx < 3;
                        return (
                          <tr key={idx} className="hover:bg-gray-50 dark:hover:bg-white/5 dark:bg-[#1a1a32]/50 transition-colors">
                            <td className="py-3 font-mono font-black">
                              <span
                                className={`inline-flex items-center justify-center w-6 h-6 rounded-lg text-[11px] ${idx === 0
                                  ? "bg-amber-100 text-amber-800 font-black"
                                  : idx === 1
                                    ? "bg-gray-200 text-gray-800"
                                    : idx === 2
                                      ? "bg-amber-50 dark:bg-amber-950/40 text-amber-700"
                                      : "text-gray-400 font-bold"
                                  }`}
                              >
                                #{player.rank || idx + 1}
                              </span>
                            </td>
                            <td className="py-3">
                              <div className="flex items-center gap-2">
                                <div
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: player.avatarColor || "#2563EB" }}
                                />
                                <span className={`font-bold ${isTop ? "text-gray-950" : "text-gray-700 dark:text-gray-300"}`}>
                                  {player.nickname}
                                </span>
                              </div>
                            </td>
                            <td className="py-3 text-center font-mono font-bold text-gray-500">
                              {player.streak && player.streak > 1 ? `${player.streak}x` : "-"}
                            </td>
                            <td className="py-3 text-right font-mono font-black text-gray-950">
                              {player.score?.toLocaleString() || 0} pts
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

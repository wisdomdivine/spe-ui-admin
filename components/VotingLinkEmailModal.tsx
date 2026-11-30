"use client";

import React, { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  IconX,
  IconSend,
  IconEye,
  IconPencil,
  IconLoader2,
  IconLink,
} from "@tabler/icons-react";

interface VotingLinkEmailModalProps {
  isOpen: boolean;
  onClose: () => void;
  isGuest: boolean;
  electionId: string;
  electionTitle: string;
  startTime?: string | null;
  endTime?: string | null;
  notVotedCount: number;
  totalWithEmailCount: number;
  defaultVotingUrl: string;
  portalUrl: string;
  sending: boolean;
  onSend: (payload: {
    mode: "not_voted" | "all";
    subject: string;
    message: string;
    voting_url: string;
  }) => Promise<void>;
}

function formatClock12(timeStr?: string | null): string | null {
  if (!timeStr) return null;
  const parts = timeStr.split(":");
  if (parts.length < 2) return null;
  const h = parseInt(parts[0], 10);
  const m = parts[1].slice(0, 2);
  if (!Number.isFinite(h)) return null;
  const ampm = h >= 12 ? "PM" : "AM";
  const hr12 = h % 12 === 0 ? 12 : h % 12;
  return `${hr12}:${m} ${ampm}`;
}

export default function VotingLinkEmailModal({
  isOpen,
  onClose,
  isGuest,
  electionTitle,
  startTime,
  endTime,
  notVotedCount,
  totalWithEmailCount,
  defaultVotingUrl,
  portalUrl,
  sending,
  onSend,
}: VotingLinkEmailModalProps) {
  const [mode, setMode] = useState<"not_voted" | "all">(notVotedCount > 0 ? "not_voted" : "all");
  const [subject, setSubject] = useState("");
  const [votingUrl, setVotingUrl] = useState(defaultVotingUrl);
  const [message, setMessage] = useState("");
  const [brandLabel, setBrandLabel] = useState(isGuest ? "SEMS" : "SPE-UI Electoral Committee");
  const [activeTab, setActiveTab] = useState<"edit" | "preview">("edit");

  const defaultBodyForCommittee = (committeeName: string) => {
    const start12 = formatClock12(startTime);
    const end12 = formatClock12(endTime);
    const windowClause =
      start12 && end12 ? ` and voting will run from ${start12} to ${end12} today` : "";

    return [
      "Dear {{VOTER_NAME}},",
      "",
      `This is to inform you that ${electionTitle} is now officially open${windowClause}.`,
      "",
      "You are kindly encouraged to participate by casting your vote within the stipulated time.",
      "",
      "Voting Link: click here",
      "",
      "Thank you for your cooperation and participation.",
      "",
      "Kind regards,",
      committeeName,
    ].join("\n");
  };

  useEffect(() => {
    if (!isOpen) return;
    setMode(notVotedCount > 0 ? "not_voted" : "all");
    setSubject(`${electionTitle} Voting Link`);
    setVotingUrl(defaultVotingUrl);
    setActiveTab("edit");

    const fallbackCommittee = isGuest ? "Electoral Committee" : "SPE-UI Electoral Committee";
    setBrandLabel(fallbackCommittee);
    setMessage(defaultBodyForCommittee(fallbackCommittee));

    if (isGuest) {
      let cancelled = false;
      fetch("/api/guest/profile")
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (cancelled || !data) return;
          const sender =
            typeof data.email_sender_name === "string" && data.email_sender_name.trim()
              ? data.email_sender_name.trim()
              : "SEMS";
          setBrandLabel(sender);
          setMessage((prev) =>
            prev.endsWith(fallbackCommittee)
              ? prev.slice(0, prev.length - fallbackCommittee.length) + sender
              : prev
          );
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, electionTitle, startTime, endTime, defaultVotingUrl, isGuest, notVotedCount]);

  const targetCount = mode === "not_voted" ? notVotedCount : totalWithEmailCount;

  const previewBlocks = useMemo(() => {
    const sample = message.replace(/\{\{VOTER_NAME\}\}/g, "Voter Name").trim();
    if (!sample) return [];
    return sample.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  }, [message]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim() || targetCount === 0 || sending) return;
    await onSend({
      mode,
      subject: subject.trim(),
      message: message.trim(),
      voting_url: votingUrl.trim() || defaultVotingUrl,
    });
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[500] flex items-center justify-center p-4 sm:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !sending && onClose()}
            className="absolute inset-0 bg-gray-900/50 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-[#131326] border border-gray-100 dark:border-gray-800 shadow-2xl p-5 sm:p-7"
          >
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <h3 className="text-lg font-black text-gray-900 dark:text-white tracking-tight">
                  Send Voting Link Email
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  Pre-filled from your election schedule. Edit the text if needed before sending.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !sending && onClose()}
                className="p-2 rounded-xl text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-[#1a1a32] transition-colors cursor-pointer"
              >
                <IconX size={18} />
              </button>
            </div>

            {/* Edit / Preview switcher */}
            <div className="flex items-center gap-1.5 bg-gray-100 dark:bg-[#1a1a32] p-1 rounded-xl w-fit mb-5">
              <button
                type="button"
                onClick={() => setActiveTab("edit")}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  activeTab === "edit"
                    ? "bg-white dark:bg-[#131326] text-gray-900 dark:text-white shadow-sm"
                    : "text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
                }`}
              >
                <IconPencil size={13} /> Edit Content
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("preview")}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  activeTab === "preview"
                    ? "bg-white dark:bg-[#131326] text-gray-900 dark:text-white shadow-sm"
                    : "text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
                }`}
              >
                <IconEye size={13} /> Preview
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {activeTab === "edit" ? (
                <>
                  {/* Recipients mode */}
                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1.5">
                      Recipients
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setMode("not_voted")}
                        disabled={notVotedCount === 0}
                        className={`text-left px-3.5 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-40 ${
                          mode === "not_voted"
                            ? "border-sky-600 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300"
                            : "border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-[#1a1a32] text-gray-600 dark:text-gray-300"
                        }`}
                      >
                        Not Voted Yet ({notVotedCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode("all")}
                        disabled={totalWithEmailCount === 0}
                        className={`text-left px-3.5 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-40 ${
                          mode === "all"
                            ? "border-sky-600 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300"
                            : "border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-[#1a1a32] text-gray-600 dark:text-gray-300"
                        }`}
                      >
                        All Assigned Voters ({totalWithEmailCount})
                      </button>
                    </div>
                  </div>

                  {/* Subject */}
                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1.5">
                      Subject
                    </label>
                    <input
                      type="text"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm font-semibold focus:border-sky-500 outline-none"
                    />
                  </div>

                  {/* Destination Voting URL */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-1">
                        <IconLink size={12} /> Voting Link Destination
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setVotingUrl(defaultVotingUrl)}
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md cursor-pointer ${
                            votingUrl === defaultVotingUrl
                              ? "bg-sky-100 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300"
                              : "text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                          }`}
                        >
                          Direct Election Link
                        </button>
                        <button
                          type="button"
                          onClick={() => setVotingUrl(portalUrl)}
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md cursor-pointer ${
                            votingUrl === portalUrl
                              ? "bg-sky-100 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300"
                              : "text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                          }`}
                        >
                          Portal Home
                        </button>
                      </div>
                    </div>
                    <input
                      type="url"
                      value={votingUrl}
                      onChange={(e) => setVotingUrl(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-[#1a1a32] text-gray-700 dark:text-gray-200 text-xs font-mono focus:border-sky-500 outline-none"
                    />
                  </div>

                  {/* Body Content */}
                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1.5">
                      Message Content
                    </label>
                    <textarea
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      rows={11}
                      className="w-full px-3.5 py-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-[#1a1a32] text-gray-900 dark:text-white text-sm leading-relaxed focus:border-sky-500 outline-none resize-y"
                    />
                    <p className="text-[11px] text-gray-400 mt-1.5">
                      Use <span className="font-mono font-semibold text-gray-500 dark:text-gray-300">{"{{VOTER_NAME}}"}</span> for each voter&apos;s name. Typing <span className="font-semibold text-sky-600 dark:text-sky-400">click here</span> automatically turns into a clickable voting link.
                    </p>
                  </div>
                </>
              ) : (
                <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white overflow-hidden">
                  <div className="bg-gray-900 px-4 py-3 text-white">
                    <p className="text-xs font-bold">{subject || "Voting Link"}</p>
                    <p className="text-[11px] text-gray-400 mt-0.5">To: {targetCount} recipient{targetCount !== 1 ? "s" : ""}</p>
                  </div>
                  <div className="p-5 sm:p-6 bg-white text-gray-900 space-y-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                      {brandLabel}
                    </p>
                    {previewBlocks.map((block, idx) => (
                      <p key={idx} className="text-sm leading-relaxed text-gray-800 whitespace-pre-line">
                        {block.split(/(click here)/gi).map((part, pIdx) =>
                          /^click here$/i.test(part) ? (
                            <span key={pIdx} className="text-blue-600 underline font-semibold">
                              {part}
                            </span>
                          ) : (
                            <React.Fragment key={pIdx}>{part}</React.Fragment>
                          )
                        )}
                      </p>
                    ))}
                    <div className="border-t border-gray-200 pt-4">
                      <p className="text-xs font-semibold text-gray-400">Powered by SEMS</p>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-gray-100 dark:border-gray-800">
                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                  Sending to {targetCount} voter{targetCount !== 1 ? "s" : ""}
                </span>
                <div className="flex items-center gap-2 justify-end">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={sending}
                    className="px-4 py-2.5 rounded-xl text-xs font-bold text-gray-500 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-[#1a1a32] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={sending || targetCount === 0 || !subject.trim() || !message.trim()}
                    className="flex items-center gap-2 bg-sky-600 text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-sky-700 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {sending ? <IconLoader2 size={15} className="animate-spin" /> : <IconSend size={15} />}
                    Send Voting Links ({targetCount})
                  </button>
                </div>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

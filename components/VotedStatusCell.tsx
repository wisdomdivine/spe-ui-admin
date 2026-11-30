"use client";

import React from "react";
import { formatVotedTimestamp } from "@/lib/voter-roll-display";

interface VotedStatusCellProps {
  hasVoted: boolean;
  voteSerial?: number | null;
  votedAt?: string | null;
}

export default function VotedStatusCell({
  hasVoted,
  voteSerial,
  votedAt,
}: VotedStatusCellProps) {
  if (!hasVoted) {
    return (
      <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-gray-100 dark:bg-[#1a1a32] text-gray-400 dark:text-gray-500">
        No
      </span>
    );
  }

  const timestampLabel = formatVotedTimestamp(votedAt);

  return (
    <div className="flex flex-col items-start gap-0.5">
      <div className="flex items-center gap-1.5">
        <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-green-50 dark:bg-green-950/40 text-green-600 dark:text-green-400">
          Yes
        </span>
        {voteSerial != null && Number.isFinite(voteSerial) && (
          <span
            title="Ballot confirmation serial number"
            className="text-[10px] font-black font-mono px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 tabular-nums"
          >
            #{voteSerial}
          </span>
        )}
      </div>
      {timestampLabel && (
        <span className="text-[11px] font-medium text-gray-400 dark:text-gray-500 tabular-nums">
          {timestampLabel}
        </span>
      )}
    </div>
  );
}

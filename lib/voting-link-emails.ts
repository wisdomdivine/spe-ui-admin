export interface VotingLinkCandidateRow {
  voter_id: string;
  name?: string | null;
  email?: string | null;
  has_voted?: boolean | null;
}

function formatShortTime(timeStr?: string | null): string | null {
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

export function formatElectionScheduleLabel(election: {
  election_date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
}): string | null {
  if (!election.election_date || !election.start_time || !election.end_time) return null;
  const dateObj = new Date(`${election.election_date}T00:00:00`);
  const dateLabel = Number.isNaN(dateObj.getTime())
    ? election.election_date
    : dateObj.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
  const startLabel = formatShortTime(election.start_time);
  const endLabel = formatShortTime(election.end_time);
  if (!startLabel || !endLabel) return dateLabel;
  return `${dateLabel}, ${startLabel} to ${endLabel}`;
}

export function selectVotingLinkRecipients({
  voters,
  mode,
  filterVoterIds,
}: {
  voters: VotingLinkCandidateRow[];
  mode: "not_voted" | "all";
  filterVoterIds: Set<string> | null;
}): { id: string; email: string; label: string }[] {
  let targets = voters.filter((v) => v.email && v.email.trim().length > 0);
  if (filterVoterIds) {
    targets = targets.filter((v) => filterVoterIds.has(v.voter_id));
  } else if (mode === "not_voted") {
    targets = targets.filter((v) => !v.has_voted);
  }
  return targets.map((v) => ({
    id: v.voter_id,
    email: (v.email || "").trim(),
    label: v.name || "Voter",
  }));
}

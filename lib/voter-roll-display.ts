export type VotedSortMode = "voted_desc" | "voted_asc" | "default";

export const NEXT_VOTED_SORT_MODE: Record<VotedSortMode, VotedSortMode> = {
  voted_desc: "voted_asc",
  voted_asc: "default",
  default: "voted_desc",
};

export const VOTED_SORT_LABELS: Record<VotedSortMode, string> = {
  voted_desc: "Sorting: Voted (Newest)",
  voted_asc: "Sorting: Voted (#1 First)",
  default: "Sorting: Default",
};

/** Format voter cast timestamp cleanly in local time without guardrail-disallowed punctuation. */
export function formatVotedTimestamp(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
}

export interface SearchableVoterFields {
  name?: string | null;
  matric_number?: string | null;
  email?: string | null;
  constituency?: string | null;
  has_voted?: boolean;
  voted_at?: string | null;
  vote_serial?: number | null;
}

/** Match search query against voter identity fields or serial number (#53 for exact serial, 53 for substring). */
export function matchesVoterRollSearch(voter: SearchableVoterFields, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  if (q.startsWith("#")) {
    const numQuery = q.slice(1).trim();
    if (!numQuery) return voter.vote_serial != null;
    return voter.vote_serial != null && String(voter.vote_serial) === numQuery;
  }
  const name = (voter.name || "").toLowerCase();
  const matric = (voter.matric_number || "").toLowerCase();
  const email = (voter.email || "").toLowerCase();
  const constituency = (voter.constituency || "").toLowerCase();
  const serial = voter.vote_serial != null ? String(voter.vote_serial) : "";
  return (
    name.includes(q) ||
    matric.includes(q) ||
    email.includes(q) ||
    constituency.includes(q) ||
    serial.includes(q)
  );
}

/** Sort voter roll placing voted voters first ordered by serial number / timestamp when active. */
export function sortVotersRoll<T extends { has_voted: boolean; vote_serial?: number | null; voted_at?: string | null }>(
  voters: T[],
  mode: VotedSortMode
): T[] {
  if (mode === "default") return voters;
  const dir = mode === "voted_desc" ? -1 : 1;
  return [...voters].sort((a, b) => {
    if (a.has_voted !== b.has_voted) return a.has_voted ? -1 : 1;
    if (!a.has_voted && !b.has_voted) return 0;

    const sA = a.vote_serial ?? null;
    const sB = b.vote_serial ?? null;
    if (sA !== null && sB !== null && sA !== sB) {
      return (sA - sB) * dir;
    }
    if (sA !== null && sB === null) return -1;
    if (sA === null && sB !== null) return 1;

    const tA = a.voted_at ? Date.parse(a.voted_at) : NaN;
    const tB = b.voted_at ? Date.parse(b.voted_at) : NaN;
    if (Number.isFinite(tA) && Number.isFinite(tB) && tA !== tB) {
      return (tA - tB) * dir;
    }
    return 0;
  });
}

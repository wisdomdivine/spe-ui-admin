"use client";

import React, { useState } from "react";
import { IconCheck, IconPlus, IconUsers, IconX } from "@tabler/icons-react";

interface EligibilitySelectorProps {
  eligibleLevels: string[];
  eligibleDepartments: string[];
  eligibleConstituencies: string[];
  onChangeLevels: (next: string[]) => void;
  onChangeDepartments: (next: string[]) => void;
  onChangeConstituencies: (next: string[]) => void;
  availableLevels: string[];
  availableDepartments: string[];
  availableConstituencies: string[];
}

function TagGroup({
  label,
  placeholder,
  selected,
  suggestions,
  onChange,
}: {
  label: string;
  placeholder: string;
  selected: string[];
  suggestions: string[];
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState("");

  const hasValue = (val: string) =>
    selected.some((s) => s.toLowerCase() === val.trim().toLowerCase());

  const toggle = (val: string) => {
    const clean = val.trim();
    if (!clean) return;
    if (hasValue(clean)) {
      onChange(selected.filter((s) => s.toLowerCase() !== clean.toLowerCase()));
    } else {
      onChange([...selected, clean]);
    }
  };

  const addDraft = () => {
    const clean = draft.trim();
    if (!clean) return;
    if (!hasValue(clean)) {
      onChange([...selected, clean]);
    }
    setDraft("");
  };

  return (
    <div className="space-y-2">
      <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest">
        {label}
      </label>

      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((val) => (
            <span
              key={val}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/50 text-teal-800 dark:text-teal-300 text-xs font-bold"
            >
              {val}
              <button
                type="button"
                onClick={() => toggle(val)}
                className="hover:text-red-500 cursor-pointer"
                aria-label={`Remove ${val}`}
              >
                <IconX size={12} />
              </button>
            </span>
          ))}
        </div>
      )}

      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((sug) => {
            const active = hasValue(sug);
            return (
              <button
                key={sug}
                type="button"
                onClick={() => toggle(sug)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                  active
                    ? "bg-teal-600 text-white border-teal-600"
                    : "bg-white dark:bg-[#131326] text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-teal-400"
                }`}
              >
                {active ? <IconCheck size={12} /> : <IconPlus size={12} />}
                {sug}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addDraft();
            }
          }}
          placeholder={placeholder}
          className="flex-1 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#131326] text-xs font-medium text-gray-900 dark:text-white focus:border-teal-500 focus:ring-1 focus:ring-teal-500 outline-none"
        />
        <button
          type="button"
          onClick={addDraft}
          disabled={!draft.trim()}
          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-gray-100 dark:bg-white/10 hover:bg-gray-200 dark:hover:bg-white/20 text-xs font-bold text-gray-700 dark:text-gray-200 disabled:opacity-40 cursor-pointer shrink-0"
        >
          <IconPlus size={13} /> Add
        </button>
      </div>
    </div>
  );
}

export default function EligibilitySelector({
  eligibleLevels,
  eligibleDepartments,
  eligibleConstituencies,
  onChangeLevels,
  onChangeDepartments,
  onChangeConstituencies,
  availableLevels,
  availableDepartments,
  availableConstituencies,
}: EligibilitySelectorProps) {
  const totalRules =
    eligibleLevels.length + eligibleDepartments.length + eligibleConstituencies.length;

  return (
    <div className="p-4 rounded-2xl border border-gray-100 dark:border-gray-800 bg-gray-50/70 dark:bg-[#1a1a32]/50 space-y-3.5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <IconUsers size={14} className="text-teal-600 dark:text-teal-400" />
            <span className="text-xs font-bold text-gray-900 dark:text-white">
              Voter Eligibility / Constituency Restriction
            </span>
          </div>
          <p className="text-[11px] text-gray-500 mt-0.5">
            Leave all blank to allow every voter. Add specific levels, departments, or constituencies (e.g. A1 for Block A Floor 1) so this position only appears on matching voters&apos; ballots.
          </p>
        </div>
        <span
          className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full shrink-0 ${
            totalRules > 0
              ? "bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300"
              : "bg-gray-200/70 dark:bg-white/10 text-gray-500 dark:text-gray-400"
          }`}
        >
          {totalRules > 0 ? "Restricted" : "All Voters"}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-gray-200/70 dark:border-gray-800">
        <TagGroup
          label="Allowed Levels"
          placeholder="e.g. 100, 200"
          selected={eligibleLevels}
          suggestions={availableLevels}
          onChange={onChangeLevels}
        />
        <TagGroup
          label="Allowed Departments"
          placeholder="e.g. Petroleum Eng."
          selected={eligibleDepartments}
          suggestions={availableDepartments}
          onChange={onChangeDepartments}
        />
        <TagGroup
          label="Allowed Constituencies"
          placeholder="e.g. A1, B2"
          selected={eligibleConstituencies}
          suggestions={availableConstituencies}
          onChange={onChangeConstituencies}
        />
      </div>
    </div>
  );
}

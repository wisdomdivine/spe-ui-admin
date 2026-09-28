"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import { motion } from "framer-motion";
import {
  IconUsers,
  IconSearch,
  IconCalendar,
  IconClock,
  IconMail,
  IconPhone,
  IconArrowLeft,
  IconLoader2,
  IconCircleCheck,
  IconCircleX,
  IconDownload,
  IconBuilding,
  IconRotateClockwise,
  IconChevronLeft,
  IconChevronRight,
} from "@tabler/icons-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

interface Registration {
  id: string;
  event_name: string;
  name: string;
  email: string;
  department: string;
  is_spe_member: boolean;
  is_membership_active: boolean | null;
  whatsapp_number: string | null;
  created_at: string;
  day1_claimed: boolean;
  day2_claimed: boolean;
  day3_claimed: boolean;
  day4_claimed: boolean;
  day5_claimed: boolean;
  access_code: string | null;
  selected_days: string | null;
}

function isDaySelected(selectedDaysStr: string | null | undefined, dayNum: number): boolean {
  if (!selectedDaysStr || !selectedDaysStr.trim()) return true;
  const str = selectedDaysStr.toLowerCase();
  return (
    str.includes(`day ${dayNum}`) ||
    str.includes(`day${dayNum}`) ||
    str.includes(`d${dayNum}`) ||
    str.split(/[\s,]+/).includes(String(dayNum))
  );
}

function RegistrationsContent() {
  const searchParams = useSearchParams();
  const initialEventFilter = searchParams.get("event") || "All";

  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<string>(initialEventFilter);
  const [selectedStatsDay, setSelectedStatsDay] = useState<number>(1);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);

  useEffect(() => {
    fetchRegistrations();
  }, []);

  const fetchRegistrations = async () => {
    setIsRefreshing(true);
    try {
      const res = await fetch("/api/events/registrations");
      if (res.ok) {
        const data = await res.json();
        setRegistrations(data);
      }
    } catch {
    } finally {
      setLoading(false);
      setTimeout(() => {
        setIsRefreshing(false);
      }, 600);
    }
  };

  const handleClaimChange = async (reg: Registration, dayNum: number) => {
    // If attendee did not select this day, ignore
    if (!isDaySelected(reg.selected_days, dayNum)) return;

    // Once checked, a day can never be unchecked
    const isAlreadyClaimed =
      (dayNum === 1 && reg.day1_claimed) ||
      (dayNum === 2 && reg.day2_claimed) ||
      (dayNum === 3 && reg.day3_claimed) ||
      (dayNum === 4 && reg.day4_claimed) ||
      (dayNum === 5 && reg.day5_claimed);

    if (isAlreadyClaimed) return;

    const updatedFields = {
      id: reg.id,
      day1_claimed: dayNum === 1 ? true : reg.day1_claimed,
      day2_claimed: dayNum === 2 ? true : reg.day2_claimed,
      day3_claimed: dayNum === 3 ? true : reg.day3_claimed,
      day4_claimed: dayNum === 4 ? true : reg.day4_claimed,
      day5_claimed: dayNum === 5 ? true : reg.day5_claimed,
    };

    // Optimistic UI update
    setRegistrations((prev) =>
      prev.map((r) => (r.id === reg.id ? { ...r, ...updatedFields } : r))
    );

    try {
      const res = await fetch("/api/events/registrations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updatedFields),
      });

      if (!res.ok) {
        // Revert on failure
        fetchRegistrations();
      }
    } catch {
      fetchRegistrations();
    }
  };

  // Distinct list of event names from registrations
  const eventOptions = useMemo(() => {
    const names = new Set<string>();
    registrations.forEach((r) => {
      if (r.event_name) names.add(r.event_name);
    });
    return ["All", ...Array.from(names)];
  }, [registrations]);

  // Filtered registrations
  const filteredRegistrations = useMemo(() => {
    return registrations.filter((reg) => {
      const matchesEvent =
        selectedEvent === "All" ||
        reg.event_name.toLowerCase() === selectedEvent.toLowerCase();

      const query = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !query ||
        reg.name.toLowerCase().includes(query) ||
        reg.email.toLowerCase().includes(query) ||
        reg.department.toLowerCase().includes(query) ||
        (reg.access_code && reg.access_code.toLowerCase().includes(query)) ||
        reg.id.toLowerCase().includes(query) ||
        (reg.whatsapp_number && reg.whatsapp_number.includes(query));

      return matchesEvent && matchesSearch;
    });
  }, [registrations, selectedEvent, searchQuery]);

  // Reset page when search, event, or page size changes
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedEvent, searchQuery, itemsPerPage]);

  const totalPages = Math.max(1, Math.ceil(filteredRegistrations.length / itemsPerPage));

  const paginatedRegistrations = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredRegistrations.slice(start, start + itemsPerPage);
  }, [filteredRegistrations, currentPage, itemsPerPage]);

  const showingStart = filteredRegistrations.length === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1;
  const showingEnd = Math.min(currentPage * itemsPerPage, filteredRegistrations.length);

  const paginationRange = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    if (currentPage <= 4) {
      return [1, 2, 3, 4, 5, "...", totalPages];
    }
    if (currentPage >= totalPages - 3) {
      return [1, "...", totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    }
    return [1, "...", currentPage - 1, currentPage, currentPage + 1, "...", totalPages];
  }, [currentPage, totalPages]);

  // Stats calculation
  const stats = useMemo(() => {
    const targetList =
      selectedEvent === "All"
        ? registrations
        : registrations.filter(
            (r) => r.event_name.toLowerCase() === selectedEvent.toLowerCase()
          );

    return {
      total: targetList.length,
      speMembers: targetList.filter((r) => r.is_spe_member).length,
      activeMembers: targetList.filter(
        (r) => r.is_spe_member && r.is_membership_active
      ).length,
      waitlist: targetList.filter((r) => !r.is_spe_member).length,
    };
  }, [registrations, selectedEvent]);

  // Daily check-in stats calculation for selected day
  const dayStats = useMemo(() => {
    const targetList =
      selectedEvent === "All"
        ? registrations
        : registrations.filter(
            (r) => r.event_name.toLowerCase() === selectedEvent.toLowerCase()
          );

    const daySelectedAttendees = targetList.filter((r) =>
      isDaySelected(r.selected_days, selectedStatsDay)
    );

    const checkedInCount = daySelectedAttendees.filter((r) => {
      if (selectedStatsDay === 1) return r.day1_claimed;
      if (selectedStatsDay === 2) return r.day2_claimed;
      if (selectedStatsDay === 3) return r.day3_claimed;
      if (selectedStatsDay === 4) return r.day4_claimed;
      if (selectedStatsDay === 5) return r.day5_claimed;
      return false;
    }).length;

    const notCheckedInCount = Math.max(0, daySelectedAttendees.length - checkedInCount);
    const checkInRate =
      daySelectedAttendees.length > 0
        ? Math.round((checkedInCount / daySelectedAttendees.length) * 100)
        : 0;

    return {
      day: selectedStatsDay,
      totalExpected: daySelectedAttendees.length,
      checkedIn: checkedInCount,
      notCheckedIn: notCheckedInCount,
      checkInRate,
    };
  }, [registrations, selectedEvent, selectedStatsDay]);

  const formatDate = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return {
        date: d.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        }),
        time: d.toLocaleTimeString("en-US", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      };
    } catch {
      return { date: isoString, time: "" };
    }
  };

  // Export to CSV
  const exportToCSV = () => {
    if (filteredRegistrations.length === 0) return;

    const headers = [
      "ID",
      "Event Name",
      "Name",
      "Email",
      "Department",
      "SPE Member",
      "Membership Active",
      "Access Code",
      "Selected Days",
      "Day 1 Claimed",
      "Day 2 Claimed",
      "Day 3 Claimed",
      "Day 4 Claimed",
      "Day 5 Claimed",
      "WhatsApp",
      "Registration Date",
    ];

    const rows = filteredRegistrations.map((r) => [
      r.id,
      `"${r.event_name.replace(/"/g, '""')}"`,
      `"${r.name.replace(/"/g, '""')}"`,
      r.email,
      `"${r.department.replace(/"/g, '""')}"`,
      r.is_spe_member ? "Yes" : "No",
      r.is_membership_active === true
        ? "Active"
        : r.is_membership_active === false
        ? "Inactive"
        : "N/A",
      r.access_code || "N/A",
      `"${(r.selected_days || "").replace(/"/g, '""')}"`,
      r.day1_claimed ? "Yes" : "No",
      r.day2_claimed ? "Yes" : "No",
      r.day3_claimed ? "Yes" : "No",
      r.day4_claimed ? "Yes" : "No",
      r.day5_claimed ? "Yes" : "No",
      r.whatsapp_number ? `'${r.whatsapp_number}` : "N/A",
      r.created_at,
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    const cleanEventName = selectedEvent.replace(/[^a-zA-Z0-9]/g, "_");
    link.setAttribute(
      "download",
      `event_registrations_${cleanEventName}_${
        new Date().toISOString().split("T")[0]
      }.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (loading) {
    return (
      <div className="p-4 sm:p-6 lg:p-12 flex items-center justify-center min-h-[60vh]">
        <IconLoader2 className="animate-spin text-blue-600 dark:text-blue-400" size={32} />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-12">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-7xl mx-auto"
      >
        {/* Navigation & Header */}
        <div className="mb-8">
          <Link
            href="/events"
            className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-widest text-gray-400 hover:text-blue-600 dark:text-blue-400 transition-colors mb-6"
          >
            <IconArrowLeft size={16} />
            Back to Events
          </Link>

          <header className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <h2 className="text-4xl font-black text-gray-950 tracking-tight">
                Event Registrations
              </h2>
              <p className="text-gray-500 font-bold mt-2">
                View, search and export attendees registered for chapter events.
              </p>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap gap-3 sm:gap-4 w-full sm:w-auto">
              <button
                onClick={fetchRegistrations}
                disabled={isRefreshing}
                className="group flex-1 sm:flex-none justify-center bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 active:scale-[0.98] text-gray-800 px-5 sm:px-8 py-3.5 sm:py-4 rounded-xl sm:rounded-[2rem] font-black text-xs uppercase tracking-widest transition-all flex items-center gap-3 disabled:opacity-75"
              >
                <IconRotateClockwise
                  size={16}
                  className={`transition-transform duration-500 ${
                    isRefreshing ? "animate-spin" : "group-hover:rotate-180"
                  }`}
                />
                Refresh
              </button>
              <button
                onClick={exportToCSV}
                disabled={filteredRegistrations.length === 0}
                className="flex-1 sm:flex-none justify-center bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-5 sm:px-8 py-3.5 sm:py-4 rounded-xl sm:rounded-[2rem] font-black text-xs uppercase tracking-widest transition-all flex items-center gap-3"
              >
                <IconDownload size={16} />
                Export CSV
              </button>
            </div>
          </header>
        </div>

        {/* Overview Stat Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6 mb-6">
          <div className="bg-white dark:bg-[#131326] p-4 sm:p-6 rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent flex items-center gap-4 sm:gap-5">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center font-black shrink-0">
              <IconUsers size={22} />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase text-gray-400 tracking-widest">
                Total Registrations
              </p>
              <h4 className="text-xl sm:text-2xl font-black text-gray-950 mt-1">
                {stats.total}
              </h4>
            </div>
          </div>

          <div className="bg-white dark:bg-[#131326] p-4 sm:p-6 rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent flex items-center gap-4 sm:gap-5">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-green-50 dark:bg-green-950/40 text-green-600 flex items-center justify-center font-black shrink-0">
              <IconCircleCheck size={22} />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase text-gray-400 tracking-widest">
                Active SPE Members
              </p>
              <h4 className="text-xl sm:text-2xl font-black text-gray-950 mt-1">
                {stats.activeMembers}
              </h4>
            </div>
          </div>

          <div className="bg-white dark:bg-[#131326] p-4 sm:p-6 rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent flex items-center gap-4 sm:gap-5">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 flex items-center justify-center font-black shrink-0">
              <IconClock size={22} />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase text-gray-400 tracking-widest">
                Guest Waitlist
              </p>
              <h4 className="text-xl sm:text-2xl font-black text-gray-950 mt-1">
                {stats.waitlist}
              </h4>
            </div>
          </div>
        </div>

        {/* Daily Check-In Attendance Tracker */}
        <div className="bg-white dark:bg-[#131326] p-4 sm:p-6 rounded-2xl sm:rounded-[2.5rem] border border-gray-100 dark:border-transparent mb-8 sm:mb-10">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-blue-600 dark:text-blue-400">
                Daily Check-In Tracker
              </span>
              <h3 className="text-base font-black text-gray-950 mt-0.5">
                Day {selectedStatsDay} Attendance Breakdown
              </h3>
            </div>

            {/* Day Toggles */}
            <div className="flex items-center gap-1.5 bg-gray-50 dark:bg-[#1a1a32] p-1.5 rounded-xl sm:rounded-2xl border border-gray-100 dark:border-transparent self-start sm:self-auto overflow-x-auto max-w-full">
              {[1, 2, 3, 4, 5].map((d) => (
                <button
                  key={d}
                  onClick={() => setSelectedStatsDay(d)}
                  className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg sm:rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap ${
                    selectedStatsDay === d
                      ? "bg-white dark:bg-[#131326] text-gray-950 shadow-sm border border-gray-100 dark:border-transparent"
                      : "text-gray-400 hover:text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:bg-gray-800/60"
                  }`}
                >
                  Day {d}
                </button>
              ))}
            </div>
          </div>

          {/* 2 Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
            {/* Card 1: Checked In */}
            <div className="p-4 sm:p-6 rounded-xl sm:rounded-[2rem] bg-emerald-50 dark:bg-emerald-950/40/50 border border-emerald-100 flex items-center justify-between">
              <div className="flex items-center gap-4 sm:gap-5">
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-emerald-100/80 text-emerald-700 flex items-center justify-center font-black shrink-0">
                  <IconCircleCheck size={24} />
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase text-emerald-700/80 tracking-widest">
                    Day {selectedStatsDay} Checked In
                  </p>
                  <h4 className="text-2xl sm:text-3xl font-black text-emerald-950 mt-0.5">
                    {dayStats.checkedIn}
                  </h4>
                  <p className="text-[11px] font-bold text-emerald-700 mt-1">
                    {dayStats.checkInRate}% of {dayStats.totalExpected} registered attendees
                  </p>
                </div>
              </div>
            </div>

            {/* Card 2: Not Checked In */}
            <div className="p-4 sm:p-6 rounded-xl sm:rounded-[2rem] bg-amber-50 dark:bg-amber-950/40/40 border border-amber-100 flex items-center justify-between">
              <div className="flex items-center gap-4 sm:gap-5">
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-amber-100/80 text-amber-700 flex items-center justify-center font-black shrink-0">
                  <IconClock size={24} />
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase text-amber-700/80 tracking-widest">
                    Day {selectedStatsDay} Not Checked In
                  </p>
                  <h4 className="text-2xl sm:text-3xl font-black text-amber-950 mt-0.5">
                    {dayStats.notCheckedIn}
                  </h4>
                  <p className="text-[11px] font-bold text-amber-700 mt-1">
                    Pending check-in out of {dayStats.totalExpected} expected
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Filter Controls & Search */}
        <div className="bg-white dark:bg-[#131326] p-4 sm:p-6 rounded-2xl sm:rounded-[2.5rem] border border-gray-100 dark:border-transparent mb-8 sm:mb-10 flex flex-col md:flex-row gap-4 sm:gap-6 items-center">
          <div className="flex-1 relative w-full">
            <IconSearch
              className="absolute left-5 sm:left-6 top-1/2 -translate-y-1/2 text-gray-300"
              size={18}
            />
            <input
              type="text"
              placeholder="Search attendees by name, email, code, ticket ID, department..."
              className="w-full bg-gray-50 dark:bg-[#1a1a32] border-none rounded-2xl sm:rounded-3xl pl-12 sm:pl-14 pr-4 sm:pr-6 py-3.5 sm:py-4 font-bold text-sm focus:ring-2 focus:ring-blue-500/10 placeholder-gray-300 outline-none"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          {/* Event Selector Filter */}
          <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto scrollbar-hide">
            <span className="text-[10px] font-black uppercase text-gray-400 tracking-widest shrink-0 mr-2">
              Event:
            </span>
            {eventOptions.map((evt) => (
              <button
                key={evt}
                onClick={() => setSelectedEvent(evt)}
                className={`px-4 sm:px-5 py-2.5 sm:py-3 rounded-xl sm:rounded-2xl text-[10px] font-black uppercase tracking-widest whitespace-nowrap transition-all ${
                  selectedEvent.toLowerCase() === evt.toLowerCase()
                    ? "bg-gray-950 text-white"
                    : "bg-gray-50 dark:bg-[#1a1a32] text-gray-400 hover:bg-gray-100 dark:bg-gray-800"
                }`}
              >
                {evt}
              </button>
            ))}
          </div>
        </div>

        {/* Table of Registrations */}
        {filteredRegistrations.length === 0 ? (
          <div className="text-center py-16 sm:py-24 bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[3rem] border-2 border-dashed border-gray-100 dark:border-transparent">
            <div className="w-16 h-16 sm:w-20 sm:h-20 bg-gray-50 dark:bg-[#1a1a32] rounded-2xl sm:rounded-3xl flex items-center justify-center text-gray-300 mx-auto mb-4 sm:mb-6">
              <IconUsers size={32} />
            </div>
            <h3 className="text-lg sm:text-xl font-black text-gray-950">
              No registrations found
            </h3>
            <p className="text-gray-400 font-medium text-xs sm:text-sm mt-1 px-4">
              {searchQuery
                ? "No attendees match your search query."
                : "Registrations will appear here once attendees sign up."}
            </p>
          </div>
        ) : (
          <div className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[3rem] border border-gray-50 overflow-hidden w-full max-w-full">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-50 text-[10px] font-black text-gray-400 uppercase tracking-[0.2em] whitespace-nowrap">
                    <th className="px-4 sm:px-8 py-4 sm:py-7">Attendee</th>
                    <th className="px-4 sm:px-8 py-4 sm:py-7">Access Code</th>
                    <th className="px-4 sm:px-8 py-4 sm:py-7">Day Claims</th>
                    <th className="px-4 sm:px-8 py-4 sm:py-7">Department</th>
                    <th className="px-4 sm:px-8 py-4 sm:py-7">Membership Status</th>
                    <th className="px-4 sm:px-8 py-4 sm:py-7">WhatsApp / Contact</th>
                    <th className="px-4 sm:px-8 py-4 sm:py-7">Registered Date & Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 dark:divide-transparent">
                  {paginatedRegistrations.map((reg) => {
                    const { date, time } = formatDate(reg.created_at);
                    return (
                      <tr
                        key={reg.id}
                        className="group hover:bg-gray-50 dark:hover:bg-white/5 dark:bg-[#1a1a32]/50 transition-colors whitespace-nowrap"
                      >
                        {/* Name & Email */}
                        <td className="px-4 sm:px-8 py-4 sm:py-6">
                          <div className="space-y-1">
                            <div className="font-black text-gray-950 text-sm">
                              {reg.name}
                            </div>
                            <div className="flex items-center gap-2 text-xs font-bold text-gray-400">
                              <span className="flex items-center gap-1.5">
                                <IconMail size={13} className="text-blue-500" />
                                {reg.email}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* Access Code */}
                        <td className="px-4 sm:px-8 py-4 sm:py-6">
                          {reg.access_code ? (
                            <div className="text-sm sm:text-base font-black font-mono text-blue-600 dark:text-blue-400 tracking-wider">
                              {reg.access_code}
                            </div>
                          ) : (
                            <span className="text-xs font-bold text-gray-300">
                              -
                            </span>
                          )}
                        </td>

                        {/* Day Claims */}
                        <td className="px-4 sm:px-8 py-4 sm:py-6">
                          <div className="flex gap-3 sm:gap-4 items-center">
                            {[1, 2, 3, 4, 5].map((dayNum) => {
                              const isSelected = isDaySelected(reg.selected_days, dayNum);
                              const isClaimed = !!reg[`day${dayNum}_claimed` as keyof Registration];
                              const dayLabel = `D${dayNum}`;

                              if (!isSelected) {
                                return (
                                  <div
                                    key={dayNum}
                                    className="flex items-center gap-1 sm:gap-1.5 cursor-not-allowed opacity-50 select-none"
                                    title={`Day ${dayNum} not selected`}
                                  >
                                    <div className="w-4 h-4 rounded-[4px] bg-black border border-black shadow-xs flex items-center justify-center shrink-0" />
                                    <span className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                                      {dayLabel}
                                    </span>
                                  </div>
                                );
                              }

                              return (
                                <label
                                  key={dayNum}
                                  className={`flex items-center gap-1 sm:gap-1.5 ${
                                    isClaimed ? "cursor-not-allowed opacity-90" : "cursor-pointer"
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isClaimed}
                                    disabled={isClaimed}
                                    onChange={() => !isClaimed && handleClaimChange(reg, dayNum)}
                                    className="rounded border-gray-200 dark:border-gray-800 text-blue-600 dark:text-blue-400 focus:ring-blue-500 w-4 h-4 cursor-pointer disabled:cursor-not-allowed"
                                  />
                                  <span
                                    className={`text-[10px] font-black uppercase tracking-wider ${
                                      isClaimed ? "text-green-600 font-black" : "text-gray-400 font-bold"
                                    }`}
                                  >
                                    {dayLabel}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </td>

                        {/* Department */}
                        <td className="px-4 sm:px-8 py-4 sm:py-6">
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-2 text-xs font-bold text-gray-700 dark:text-gray-300">
                              <IconBuilding size={14} className="text-gray-300" />
                              {reg.department}
                            </div>
                            {reg.selected_days && (
                              <div className="text-[10px] font-bold text-gray-400 bg-gray-50 dark:bg-[#1a1a32] border border-gray-100 dark:border-transparent rounded-lg px-2 py-1 w-fit uppercase tracking-widest text-[8px] font-black">
                                {reg.selected_days}
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Membership Status Badge */}
                        <td className="px-4 sm:px-8 py-4 sm:py-6">
                          {reg.is_spe_member ? (
                            reg.is_membership_active ? (
                              <span className="inline-flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest px-3 py-1 sm:px-3.5 sm:py-1.5 rounded-full border text-green-700 dark:text-green-400 border-green-200 bg-green-50 dark:bg-green-950/40">
                                <IconCircleCheck size={13} />
                                Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest px-3 py-1 sm:px-3.5 sm:py-1.5 rounded-full border text-amber-700 border-amber-200 bg-amber-50 dark:bg-amber-950/40">
                                <IconCircleX size={13} />
                                Inactive
                              </span>
                            )
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest px-3 py-1 sm:px-3.5 sm:py-1.5 rounded-full border text-blue-700 border-blue-200 bg-blue-50 dark:bg-blue-950/40">
                              <IconClock size={13} />
                              Waitlist Guest
                            </span>
                          )}
                        </td>

                        {/* WhatsApp Number or N/A */}
                        <td className="px-4 sm:px-8 py-4 sm:py-6">
                          {reg.whatsapp_number ? (
                            <div className="flex items-center gap-2 text-xs font-bold text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/40/60 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl border border-green-100 w-fit">
                              <IconPhone size={13} />
                              {reg.whatsapp_number}
                            </div>
                          ) : (
                            <span className="text-xs font-bold text-gray-300">
                              -
                            </span>
                          )}
                        </td>

                        {/* Date & Time */}
                        <td className="px-4 sm:px-8 py-4 sm:py-6">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 text-xs font-bold text-gray-700 dark:text-gray-300">
                              <IconCalendar size={13} className="text-blue-500" />
                              {date}
                            </div>
                            <div className="flex items-center gap-2 text-[10px] font-bold text-gray-400">
                              <IconClock size={12} className="text-gray-300" />
                              {time}
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {filteredRegistrations.length > 0 && (
              <div className="border-t border-gray-100 dark:border-transparent px-4 sm:px-8 py-4 sm:py-5 flex flex-col sm:flex-row items-center justify-between gap-4 bg-white dark:bg-[#131326]">
                {/* Left: Showing Range & Per Page Selector */}
                <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs text-gray-500 font-medium">
                  <span>
                    Showing <strong className="text-gray-950 font-black">{showingStart}</strong> to{" "}
                    <strong className="text-gray-950 font-black">{showingEnd}</strong> of{" "}
                    <strong className="text-gray-950 font-black">{filteredRegistrations.length}</strong> attendees
                  </span>
                  <div className="flex items-center gap-2 border-l border-gray-100 dark:border-transparent pl-3 sm:pl-4">
                    <span className="text-[10px] font-black uppercase tracking-wider text-gray-400">Per page:</span>
                    <div className="flex items-center gap-1">
                      {[25, 50, 100].map((size) => (
                        <button
                          key={size}
                          onClick={() => setItemsPerPage(size)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-black transition-colors ${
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
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-[#1a1a32] hover:bg-gray-100 dark:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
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
                      const isCurrent = page === currentPage;
                      return (
                        <button
                          key={`page-${page}`}
                          onClick={() => setCurrentPage(page as number)}
                          className={`min-w-[32px] h-8 px-2 rounded-xl text-xs font-black transition-colors ${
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
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage >= totalPages}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-[#1a1a32] hover:bg-gray-100 dark:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Next
                    <IconChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}

export default function EventRegistrationsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-4 sm:p-6 lg:p-12 flex items-center justify-center min-h-[60vh]">
          <IconLoader2 className="animate-spin text-blue-600 dark:text-blue-400" size={32} />
        </div>
      }
    >
      <RegistrationsContent />
    </Suspense>
  );
}

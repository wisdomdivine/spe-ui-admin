"use client";

import { useState, useEffect, useMemo } from "react";
import { motion } from "framer-motion";
import {
  IconChartBar,
  IconEye,
  IconDeviceDesktop,
  IconDeviceMobile,
  IconDeviceTablet,
  IconWorld,
  IconTrendingUp,
  IconCalendar,
  IconLoader2,
  IconArrowUpRight,
  IconThumbUp,
  IconRefresh,
  IconUsers,
} from "@tabler/icons-react";
import Link from "next/link";

interface AnalyticsData {
  totalViews: number;
  uniqueViews: number;
  totalLikes: number;
  dailyViews: { date: string; views: number }[];
  devices: { device: string; count: number }[];
  referrers: { source: string; count: number }[];
  topBlogs: { blog_id: string; slug: string; title: string; views: number; likes: number }[];
  period: string;
}

const PERIODS = [
  { value: "7d", label: "7 Days" },
  { value: "30d", label: "30 Days" },
  { value: "90d", label: "90 Days" },
  { value: "all", label: "All Time" },
];

const DeviceIcon = ({ device }: { device: string }) => {
  if (device === "mobile") return <IconDeviceMobile size={16} />;
  if (device === "tablet") return <IconDeviceTablet size={16} />;
  return <IconDeviceDesktop size={16} />;
};

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState("30d");

  useEffect(() => {
    fetchAnalytics();
  }, [period]);

  const fetchAnalytics = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/analytics?period=${period}`);
      if (res.ok) {
        const d = await res.json();
        setData(d);
      }
    } catch {
      console.error("Failed to fetch analytics");
    } finally {
      setLoading(false);
    }
  };

  // Chart: compute max for scale
  const maxDaily = useMemo(() => {
    if (!data?.dailyViews.length) return 1;
    return Math.max(...data.dailyViews.map((d) => d.views), 1);
  }, [data?.dailyViews]);

  // Per-device totals
  const totalDeviceViews = useMemo(() => {
    if (!data?.devices.length) return 1;
    return data.devices.reduce((sum, d) => sum + d.count, 0) || 1;
  }, [data?.devices]);

  if (loading && !data) {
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
        {/* Header */}
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 sm:gap-8 mb-8 sm:mb-12">
          <div className="space-y-1 sm:space-y-2">
            <div className="flex items-center gap-3">
              <h2 className="text-2xl sm:text-4xl font-black text-gray-900 dark:text-white tracking-tight">Analytics</h2>
            </div>
            <p className="text-xs sm:text-sm text-gray-500 font-medium">Track blog performance and audience insights.</p>
          </div>

          {/* Period Selector + Refresh */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <button
              onClick={() => fetchAnalytics()}
              disabled={loading}
              className={`p-2.5 sm:p-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#131326] transition-all hover:bg-gray-50 dark:hover:bg-white/5 dark:bg-[#1a1a32] active:scale-95 ${loading ? "animate-spin" : ""}`}
              title="Refresh stats"
            >
              <IconRefresh size={16} className={`text-gray-500 ${loading ? "animate-spin" : ""}`} />
            </button>
            <div className="flex flex-wrap gap-1 sm:gap-2 bg-white dark:bg-[#131326] p-1 sm:p-1.5 rounded-2xl border border-gray-200 dark:border-gray-800">
            {PERIODS.map((p) => (
              <button
                key={p.value}
                onClick={() => setPeriod(p.value)}
                className={`px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${
                  period === p.value
                    ? "bg-blue-600 text-white shadow-lg shadow-blue-200"
                    : "text-gray-400 hover:text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-white/5 dark:bg-[#1a1a32]"
                }`}
              >
                {p.label}
              </button>
            ))}
            </div>
          </div>
        </header>

        {loading ? (
          <div className="flex items-center justify-center py-32">
            <IconLoader2 className="animate-spin text-gray-300" size={32} />
          </div>
        ) : !data ? (
          <div className="text-center py-20 bg-white dark:bg-[#131326] rounded-3xl border-2 border-dashed border-gray-200 dark:border-gray-800 p-6">
            <p className="text-gray-400 font-medium">Failed to load analytics data.</p>
          </div>
        ) : (
          <>
            {/* Stat Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6 mb-8 sm:mb-10">
              <StatCard
                label="Total Views"
                value={data.totalViews.toLocaleString()}
                icon={<IconEye size={18} />}
                color="blue"
              />
              <StatCard
                label="Unique Visitors"
                value={data.uniqueViews.toLocaleString()}
                icon={<IconUsers size={18} />}
                color="purple"
              />
              <StatCard
                label="Revisit Rate"
                value={
                  data.totalViews > 0
                    ? `${Math.round(((data.totalViews - data.uniqueViews) / data.totalViews) * 100)}%`
                    : "0%"
                }
                icon={<IconTrendingUp size={18} />}
                color="green"
              />
              <StatCard
                label="Total Likes"
                value={data.totalLikes.toLocaleString()}
                icon={<IconThumbUp size={18} />}
                color="orange"
              />
              <StatCard
                label="Top Device"
                value={
                  data.devices.length
                    ? data.devices.sort((a, b) => b.count - a.count)[0].device
                    : "-"
                }
                icon={<IconDeviceDesktop size={18} />}
                color="purple"
              />
              <StatCard
                label="Top Referrer"
                value={
                  data.referrers.length
                    ? data.referrers[0].source.replace(/^www\./, "")
                    : "Direct"
                }
                icon={<IconWorld size={18} />}
                color="blue"
              />
            </div>

            {/* Views Chart */}
            <div className="bg-white dark:bg-[#131326] p-4 sm:p-8 lg:p-10 rounded-2xl sm:rounded-[2.5rem] border border-gray-200 dark:border-gray-800 mb-8 sm:mb-10">
              <div className="flex items-center justify-between mb-6 sm:mb-8">
                <h3 className="text-lg sm:text-xl font-black text-gray-900 dark:text-white flex items-center gap-2 sm:gap-3">
                  <IconCalendar size={20} className="text-blue-500" />
                  Daily Views
                </h3>
                <span className="text-xs font-bold text-gray-400 uppercase tracking-widest">
                  {data.dailyViews.length} day{data.dailyViews.length !== 1 ? "s" : ""}
                </span>
              </div>

              {data.dailyViews.length === 0 ? (
                <div className="flex items-center justify-center py-16 text-gray-300 font-bold">
                  No views recorded yet for this period.
                </div>
              ) : (
                <div className="overflow-x-auto pb-2">
                  <div className="flex items-end gap-1 sm:gap-2 h-52 sm:h-64 pt-6 pb-2 min-w-[320px]">
                    {data.dailyViews.map((d, i) => {
                      const pct = maxDaily > 0 ? (d.views / maxDaily) * 100 : 0;
                      const dayLabel = new Date(d.date + "T00:00:00").toLocaleDateString("en-US", {
                        weekday: "short",
                      });
                      const dateLabel = new Date(d.date + "T00:00:00").toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      });
                      return (
                        <div
                          key={d.date}
                          className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 group relative"
                        >
                          {/* Tooltip */}
                          <div className="absolute -top-10 left-1/2 -translate-x-1/2 bg-gray-900 text-white text-[10px] font-bold py-1.5 px-3 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-20 border border-gray-800">
                            {d.views} view{d.views !== 1 ? "s" : ""} &bull; {dateLabel}
                          </div>

                          {/* Bar Track & Fill */}
                          <div className="w-full flex-1 max-h-40 sm:max-h-48 flex items-end justify-center rounded-xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-200 dark:border-gray-800 p-0.5 sm:p-1">
                            <motion.div
                              initial={{ height: "0%" }}
                              animate={{ height: d.views > 0 ? `${Math.max(pct, 10)}%` : "4px" }}
                              transition={{ delay: i * 0.02, duration: 0.4, ease: "easeOut" }}
                              className={`w-full rounded-lg transition-all ${
                                d.views > 0
                                  ? "bg-blue-600 hover:bg-blue-700"
                                  : "bg-gray-200"
                              }`}
                            />
                          </div>

                          {/* Date Label */}
                          <span className="text-[9px] font-bold text-gray-400 truncate max-w-full">
                            {dateLabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Two Column: Devices + Referrers */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8 mb-8 sm:mb-10">
              {/* Devices */}
              <div className="bg-white dark:bg-[#131326] p-5 sm:p-8 lg:p-10 rounded-2xl sm:rounded-[2.5rem] border border-gray-200 dark:border-gray-800">
                <h3 className="text-base sm:text-lg font-black text-gray-900 dark:text-white mb-6 sm:mb-8 flex items-center gap-3">
                  <IconDeviceDesktop size={20} className="text-purple-500" />
                  Devices
                </h3>
                {data.devices.length === 0 ? (
                  <p className="text-gray-300 font-medium text-sm">No data yet.</p>
                ) : (
                  <div className="space-y-4 sm:space-y-5">
                    {data.devices
                      .sort((a, b) => b.count - a.count)
                      .map((dev) => {
                        const pct = Math.round((dev.count / totalDeviceViews) * 100);
                        return (
                          <div key={dev.device} className="space-y-2">
                            <div className="flex items-center justify-between text-xs sm:text-sm">
                              <div className="flex items-center gap-2 font-bold text-gray-700 dark:text-gray-300 capitalize">
                                <DeviceIcon device={dev.device} />
                                {dev.device}
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="font-black text-gray-900 dark:text-white">{dev.count.toLocaleString()}</span>
                                <span className="text-xs text-gray-400 font-bold">({pct}%)</span>
                              </div>
                            </div>
                            <div className="h-2.5 bg-gray-50 dark:bg-[#1a1a32] rounded-full overflow-hidden border border-gray-100 dark:border-transparent">
                              <motion.div
                                initial={{ width: "0%" }}
                                animate={{ width: `${pct}%` }}
                                transition={{ duration: 0.6 }}
                                className="h-full bg-purple-50 dark:bg-purple-950/400 rounded-full"
                              />
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>

              {/* Referrers */}
              <div className="bg-white dark:bg-[#131326] p-5 sm:p-8 lg:p-10 rounded-2xl sm:rounded-[2.5rem] border border-gray-200 dark:border-gray-800">
                <h3 className="text-base sm:text-lg font-black text-gray-900 dark:text-white mb-6 sm:mb-8 flex items-center gap-3">
                  <IconWorld size={20} className="text-orange-500" />
                  Top Referrers
                </h3>
                {data.referrers.length === 0 ? (
                  <p className="text-gray-300 font-medium text-sm">No referrer data yet. Visits may be direct.</p>
                ) : (
                  <div className="space-y-3 sm:space-y-4">
                    {data.referrers.map((r, i) => (
                      <div
                        key={r.source}
                        className="flex items-center justify-between py-2.5 sm:py-3 px-3.5 sm:px-4 rounded-xl sm:rounded-2xl hover:bg-gray-50 dark:hover:bg-white/5 dark:bg-[#1a1a32] transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <span className="text-xs font-black text-gray-300 w-6">
                            {String(i + 1).padStart(2, "0")}
                          </span>
                          <span className="text-xs sm:text-sm font-bold text-gray-700 dark:text-gray-300">
                            {r.source.replace(/^www\./, "")}
                          </span>
                        </div>
                        <span className="text-xs sm:text-sm font-black text-gray-900 dark:text-white">
                          {r.count.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Top Blogs */}
            <div className="bg-white dark:bg-[#131326] p-5 sm:p-8 lg:p-10 rounded-2xl sm:rounded-[2.5rem] border border-gray-200 dark:border-gray-800">
              <h3 className="text-base sm:text-lg font-black text-gray-900 dark:text-white mb-6 sm:mb-8 flex items-center gap-3">
                <IconTrendingUp size={20} className="text-green-500" />
                Top Performing Blogs
              </h3>
              {data.topBlogs.length === 0 ? (
                <p className="text-gray-300 font-medium text-sm">No blog views recorded yet.</p>
              ) : (
                <div className="space-y-3">
                  {data.topBlogs.map((blog, i) => (
                    <div
                      key={blog.blog_id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 sm:py-4 px-4 sm:px-5 rounded-2xl hover:bg-gray-50 dark:hover:bg-white/5 dark:bg-[#1a1a32] transition-colors group border border-gray-50 sm:border-transparent"
                    >
                      <div className="flex items-center gap-3 sm:gap-4 flex-1 min-w-0">
                        <span
                          className={`text-xs sm:text-sm font-black w-7 sm:w-8 h-7 sm:h-8 rounded-xl flex items-center justify-center shrink-0 ${
                            i === 0
                              ? "bg-amber-100 text-amber-700"
                              : i === 1
                              ? "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400"
                              : i === 2
                              ? "bg-amber-50 dark:bg-amber-950/40 text-amber-800"
                              : "bg-gray-50 dark:bg-[#1a1a32] text-gray-400"
                          }`}
                        >
                          {i + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-gray-900 dark:text-white group-hover:text-blue-600 dark:text-blue-400 transition-colors truncate">
                            {blog.title}
                          </p>
                          <p className="text-xs font-medium text-gray-400">/{blog.slug}</p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 sm:gap-6 pt-2 sm:pt-0 border-t sm:border-t-0 border-gray-50">
                        <div className="text-left sm:text-right">
                          <p className="text-xs sm:text-sm font-black text-gray-900 dark:text-white">{blog.views.toLocaleString()}</p>
                          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Views</p>
                        </div>
                        <div className="text-left sm:text-right">
                          <p className="text-xs sm:text-sm font-black text-gray-900 dark:text-white">{blog.likes.toLocaleString()}</p>
                          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Likes</p>
                        </div>
                        <Link
                          href={`/analytics/${blog.blog_id}`}
                          className="p-2 text-gray-300 hover:text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:bg-blue-950/40 rounded-xl transition-all"
                          title="View details"
                        >
                          <IconArrowUpRight size={16} />
                        </Link>
                      </div>
                    </div>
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

/* ── Stat Card ── */
function StatCard({
  label,
  value,
  icon,
  color,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  color: "blue" | "green" | "purple" | "orange";
}) {
  const colorMap = {
    blue: "bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400",
    green: "bg-green-50 dark:bg-green-950/40 text-green-600",
    purple: "bg-purple-50 dark:bg-purple-950/40 text-purple-600",
    orange: "bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400",
  };

  return (
    <div className="bg-white dark:bg-[#131326] p-4 sm:p-7 rounded-2xl sm:rounded-[2rem] border border-gray-200 dark:border-gray-800 hover:border-blue-300 transition-all">
      <div className="flex items-center justify-between mb-3 sm:mb-4">
        <p className="text-[9px] sm:text-[10px] font-black text-gray-400 uppercase tracking-wider sm:tracking-[0.2em]">{label}</p>
        <div className={`p-2 sm:p-2.5 rounded-xl ${colorMap[color]}`}>{icon}</div>
      </div>
      <p className="text-xl sm:text-3xl font-black text-gray-900 dark:text-white capitalize truncate">{value}</p>
    </div>
  );
}


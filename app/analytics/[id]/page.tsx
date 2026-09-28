"use client";

import { useState, useEffect, useMemo } from "react";
import { motion } from "framer-motion";
import {
  IconArrowLeft,
  IconChartBar,
  IconEye,
  IconDeviceDesktop,
  IconDeviceMobile,
  IconDeviceTablet,
  IconWorld,
  IconCalendar,
  IconLoader2,
  IconThumbUp,
  IconUsers,
} from "@tabler/icons-react";
import Link from "next/link";
import { useParams } from "next/navigation";

interface AnalyticsData {
  totalViews: number;
  uniqueViews: number;
  totalLikes: number;
  dailyViews: { date: string; views: number }[];
  devices: { device: string; count: number }[];
  referrers: { source: string; count: number }[];
  period: string;
}

interface BlogInfo {
  id: string;
  title: string;
  slug: string;
  category: string;
  status: string;
  created_at: string;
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

export default function BlogAnalyticsPage() {
  const params = useParams();
  const blogId = params?.id as string;

  const [data, setData] = useState<AnalyticsData | null>(null);
  const [blog, setBlog] = useState<BlogInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState("30d");

  useEffect(() => {
    if (!blogId) return;
    fetchBlogInfo();
    fetchAnalytics();
  }, [blogId, period]);

  const fetchBlogInfo = async () => {
    try {
      const res = await fetch("/api/blogs");
      if (res.ok) {
        const blogs = await res.json();
        const found = blogs.find((b: BlogInfo) => b.id === blogId);
        if (found) setBlog(found);
      }
    } catch {
      console.error("Failed to fetch blog info");
    }
  };

  const fetchAnalytics = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/analytics?period=${period}&blog_id=${blogId}`);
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

  const maxDaily = useMemo(() => {
    if (!data?.dailyViews.length) return 1;
    return Math.max(...data.dailyViews.map((d) => d.views), 1);
  }, [data?.dailyViews]);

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
        <header className="mb-8 sm:mb-12">
          <Link
            href="/analytics"
            className="inline-flex items-center gap-2 text-xs font-bold text-gray-400 hover:text-blue-600 dark:text-blue-400 transition-colors mb-4 sm:mb-6 uppercase tracking-widest"
          >
            <IconArrowLeft size={16} />
            Back to All Analytics
          </Link>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 sm:gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <div className="p-2.5 sm:p-3 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 rounded-2xl shrink-0">
                  <IconChartBar size={24} className="sm:w-7 sm:h-7" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <h2 className="text-xl sm:text-3xl font-black text-gray-900 dark:text-white tracking-tight">
                      {blog?.title || "Blog Analytics"}
                    </h2>
                    {blog && (
                      <span
                        className={`px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-lg border text-[10px] sm:text-xs font-bold ${
                          blog.status === "Published"
                            ? "text-green-600 border-green-200 bg-green-50 dark:bg-green-950/40"
                            : "text-orange-600 dark:text-orange-400 border-orange-200 bg-orange-50 dark:bg-orange-950/40"
                        }`}
                      >
                        {blog.status}
                      </span>
                    )}
                  </div>
                  {blog && <p className="text-gray-400 text-xs font-bold mt-1">/{blog.slug}</p>}
                </div>
              </div>
            </div>

            {/* Period Selector */}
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
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6 mb-8 sm:mb-10">
              <div className="bg-white dark:bg-[#131326] p-5 sm:p-8 rounded-2xl sm:rounded-[2.5rem] border border-gray-200 dark:border-gray-800 flex items-center gap-4 sm:gap-6">
                <div className="p-3 sm:p-4 bg-blue-50 dark:bg-blue-950/40 rounded-2xl text-blue-600 dark:text-blue-400 shrink-0">
                  <IconEye size={24} className="sm:w-7 sm:h-7" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-wider sm:tracking-[0.2em] mb-1 truncate">
                    Total Views ({PERIODS.find((p) => p.value === period)?.label})
                  </p>
                  <p className="text-2xl sm:text-4xl font-black text-gray-900 dark:text-white">{data.totalViews.toLocaleString()}</p>
                  <p className="text-xs font-bold text-gray-400 mt-1">
                    {data.uniqueViews.toLocaleString()} unique visitor{data.uniqueViews !== 1 ? "s" : ""}
                  </p>
                </div>
              </div>
              <div className="bg-white dark:bg-[#131326] p-5 sm:p-8 rounded-2xl sm:rounded-[2.5rem] border border-gray-200 dark:border-gray-800 flex items-center gap-4 sm:gap-6">
                <div className="p-3 sm:p-4 bg-purple-50 dark:bg-purple-950/40 rounded-2xl text-purple-600 shrink-0">
                  <IconUsers size={24} className="sm:w-7 sm:h-7" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-wider sm:tracking-[0.2em] mb-1">
                    Revisit Rate
                  </p>
                  <p className="text-2xl sm:text-4xl font-black text-gray-900 dark:text-white">
                    {data.uniqueViews > 0 ? Math.round(((data.totalViews - data.uniqueViews) / data.totalViews) * 100) : 0}%
                  </p>
                </div>
              </div>
              <div className="bg-white dark:bg-[#131326] p-5 sm:p-8 rounded-2xl sm:rounded-[2.5rem] border border-gray-200 dark:border-gray-800 flex items-center gap-4 sm:gap-6">
                <div className="p-3 sm:p-4 bg-pink-50 rounded-2xl text-pink-500 shrink-0">
                  <IconThumbUp size={24} className="sm:w-7 sm:h-7" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-wider sm:tracking-[0.2em] mb-1">
                    Total Likes
                  </p>
                  <p className="text-2xl sm:text-4xl font-black text-gray-900 dark:text-white">{data.totalLikes.toLocaleString()}</p>
                </div>
              </div>
            </div>

            {/* Chart */}
            <div className="bg-white dark:bg-[#131326] p-4 sm:p-8 lg:p-10 rounded-2xl sm:rounded-[2.5rem] border border-gray-200 dark:border-gray-800 mb-8 sm:mb-10">
              <div className="flex items-center justify-between mb-6 sm:mb-8">
                <h3 className="text-base sm:text-lg font-black text-gray-900 dark:text-white flex items-center gap-2 sm:gap-3">
                  <IconCalendar size={18} className="text-blue-500" />
                  Daily Views
                </h3>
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

            {/* Devices + Referrers */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8">
              {/* Devices */}
              <div className="bg-white dark:bg-[#131326] p-5 sm:p-8 lg:p-10 rounded-2xl sm:rounded-[2.5rem] border border-gray-200 dark:border-gray-800">
                <h3 className="text-base sm:text-lg font-black text-gray-900 dark:text-white mb-6 sm:mb-8 flex items-center gap-3">
                  <IconDeviceDesktop size={18} className="text-purple-500" />
                  Devices
                </h3>
                {data.devices.length === 0 ? (
                  <p className="text-gray-300 font-medium text-sm">No data yet.</p>
                ) : (
                  <div className="space-y-4 sm:space-y-5">
                    {data.devices
                      .sort((a, b) => b.count - a.count)
                      .map((d) => (
                        <div key={d.device} className="space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 sm:gap-3 text-xs sm:text-sm font-bold text-gray-700 dark:text-gray-300 capitalize">
                              <DeviceIcon device={d.device} />
                              {d.device}
                            </div>
                            <span className="text-xs sm:text-sm font-black text-gray-900 dark:text-white">
                              {d.count}{" "}
                              <span className="text-gray-400 font-bold text-xs">
                                ({Math.round((d.count / totalDeviceViews) * 100)}%)
                              </span>
                            </span>
                          </div>
                          <div className="w-full h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${(d.count / totalDeviceViews) * 100}%` }}
                              transition={{ duration: 0.6 }}
                              className="h-full bg-purple-50 dark:bg-purple-950/400 rounded-full"
                            />
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Referrers */}
              <div className="bg-white dark:bg-[#131326] p-5 sm:p-8 lg:p-10 rounded-2xl sm:rounded-[2.5rem] border border-gray-200 dark:border-gray-800">
                <h3 className="text-base sm:text-lg font-black text-gray-900 dark:text-white mb-6 sm:mb-8 flex items-center gap-3">
                  <IconWorld size={18} className="text-orange-500" />
                  Top Referrers
                </h3>
                {data.referrers.length === 0 ? (
                  <p className="text-gray-300 font-medium text-sm">No referrer data yet.</p>
                ) : (
                  <div className="space-y-3 sm:space-y-4">
                    {data.referrers.map((r, i) => (
                      <div
                        key={r.source}
                        className="flex items-center justify-between py-2.5 sm:py-3 px-3.5 sm:px-4 rounded-xl sm:rounded-2xl hover:bg-gray-50 dark:hover:bg-white/5 dark:bg-[#1a1a32] transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <span className="text-xs font-black text-gray-300 w-6">{String(i + 1).padStart(2, "0")}</span>
                          <span className="text-xs sm:text-sm font-bold text-gray-700 dark:text-gray-300">{r.source.replace(/^www\./, "")}</span>
                        </div>
                        <span className="text-xs sm:text-sm font-black text-gray-900 dark:text-white">{r.count.toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </motion.div>
    </div>
  );
}

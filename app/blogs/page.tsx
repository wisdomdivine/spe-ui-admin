"use client";

import { useState, useEffect } from "react";
import { showConfirm } from "@/components/CustomDialog";
import { motion, AnimatePresence } from "framer-motion";
import { IconPlus, IconSearch, IconFilter, IconEdit, IconCopy, IconTrash, IconEye, IconLoader2, IconCheck, IconLink, IconFileText, IconChartBar, IconThumbUp } from "@tabler/icons-react";
import Link from "next/link";

interface Blog {
  id: string;
  title: string;
  author: string;
  created_at: string;
  status: "Published" | "Draft";
  category: string;
  read_time: string;
  slug: string;
  tags: string[];
}

export default function BlogsPage() {
  const [blogs, setBlogs] = useState<Blog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | "Published" | "Draft">("All");
  const [showFilters, setShowFilters] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [viewCounts, setViewCounts] = useState<Record<string, number>>({});
  const [likeCounts, setLikeCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    fetchBlogs();
    fetchViewCounts();
  }, []);

  const fetchViewCounts = async () => {
    try {
      const res = await fetch("/api/analytics?period=all");
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === "object") {
          setViewCounts(data.blogViewCounts || {});
          setLikeCounts(data.blogLikeCounts || {});
        }
      }
    } catch (err) {
      console.error("Failed to fetch view counts:", err);
    }
  };

  const fetchBlogs = async () => {
    try {
      setError(null);
      const res = await fetch("/api/blogs");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setBlogs(data);
        } else {
          setBlogs([]);
        }
      } else {
        const errData = await res.json().catch(() => null);
        console.error("Failed to fetch blogs:", errData);
        setBlogs([]);
      }
    } catch (err) {
      console.error("Failed to fetch blogs:", err);
      setError("Unable to load blogs. Please refresh.");
      setBlogs([]);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!(await showConfirm("Delete this post?"))) return;
    try {
      const res = await fetch(`/api/blogs/${id}`, { method: "DELETE" });
      if (res.ok) {
        setBlogs((prev) => (Array.isArray(prev) ? prev.filter((b) => b.id !== id) : []));
      }
    } catch {
      console.error("Failed to delete blog");
    }
  };

  const safeBlogs = Array.isArray(blogs) ? blogs : [];

  const filtered = safeBlogs.filter((b) => {
    if (!b) return false;
    const title = (b.title || "").toLowerCase();
    const category = (b.category || "").toLowerCase();
    const query = search.toLowerCase();
    const matchesSearch = title.includes(query) || category.includes(query);
    const matchesStatus = statusFilter === "All" || b.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "Recent";
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return "Recent";
      return d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    } catch {
      return "Recent";
    }
  };

  const getTags = (rawTags: any): string[] => {
    if (!rawTags) return [];
    if (Array.isArray(rawTags)) return rawTags.filter((t) => typeof t === "string" && t.trim().length > 0);
    if (typeof rawTags === "string") {
      return rawTags
        .replace(/^\{|\}$/g, "") // strip postgres array braces if present
        .split(",")
        .map((t) => t.trim().replace(/^"|"$/g, ""))
        .filter(Boolean);
    }
    return [];
  };

  return (
    <div className="p-4 sm:p-6 lg:p-12">
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-6xl mx-auto"
      >
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8 sm:mb-16">
          <div className="space-y-2">
            <h2 className="text-3xl sm:text-4xl font-black text-gray-900 dark:text-white tracking-tight">Blogs</h2>
            <p className="text-gray-500 font-medium text-sm sm:text-base">Manage, edit, and publish your narratives.</p>
          </div>
          
          <Link href="/blogs/new" className="flex items-center justify-center gap-3 bg-blue-600 text-white px-6 sm:px-8 py-3.5 sm:py-4 rounded-xl sm:rounded-2xl font-black text-xs sm:text-sm uppercase tracking-widest shadow-xl shadow-blue-200 hover:scale-105 active:scale-95 transition-all w-full sm:w-auto">
            <IconPlus size={18} />
            Create Story
          </Link>
        </header>

        {/* Search & Filter */}
        <div className="flex flex-col md:flex-row gap-4 mb-8 sm:mb-10">
          <div className="flex-1 bg-white dark:bg-[#131326] border border-gray-200 dark:border-gray-800 rounded-xl sm:rounded-2xl px-5 sm:px-6 py-3.5 sm:py-4 flex items-center gap-3 sm:gap-4 text-gray-400 focus-within:border-blue-300 transition-colors">
            <IconSearch size={18} />
            <input 
              type="text" 
              placeholder="Search stories..." 
              className="bg-transparent border-0 outline-none text-sm font-bold text-gray-900 dark:text-white w-full placeholder:text-gray-300" 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="relative">
            <button 
              onClick={() => setShowFilters(!showFilters)}
              className={`w-full sm:w-auto bg-white border px-5 sm:px-6 py-3.5 sm:py-4 rounded-xl sm:rounded-2xl transition-colors flex items-center justify-between sm:justify-start gap-3 font-bold text-sm ${
                statusFilter !== "All" ? "border-blue-300 text-blue-600 dark:text-blue-400" : "border-gray-200 dark:border-gray-800 text-gray-400 hover:text-gray-900 dark:text-white"
              }`}
            >
              <div className="flex items-center gap-3">
                <IconFilter size={18} />
                <span>{statusFilter === "All" ? "Filters" : statusFilter}</span>
              </div>
            </button>
            <AnimatePresence>
              {showFilters && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  className="absolute right-0 top-full mt-2 w-full sm:w-44 bg-white dark:bg-[#131326] border border-gray-200 dark:border-gray-800 rounded-2xl shadow-xl z-50 overflow-hidden"
                >
                  {(["All", "Published", "Draft"] as const).map((status) => (
                    <button
                      key={status}
                      onClick={() => { setStatusFilter(status); setShowFilters(false); }}
                      className={`w-full text-left px-5 py-3 text-sm font-bold transition-colors ${
                        statusFilter === status ? "bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400" : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5 dark:bg-[#1a1a32]"
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-32">
            <IconLoader2 className="animate-spin text-gray-300" size={32} />
          </div>
        ) : error ? (
          <div className="text-center py-24 bg-white dark:bg-[#131326] rounded-[3rem] border-2 border-dashed border-red-100">
            <p className="text-red-500 font-bold mb-4">{error}</p>
            <button
              onClick={fetchBlogs}
              className="px-6 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-blue-700 transition-colors"
            >
              Retry
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 sm:py-24 bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[3rem] border-2 border-dashed border-gray-200 dark:border-gray-800">
            <div className="w-16 h-16 sm:w-20 sm:h-20 bg-gray-50 dark:bg-[#1a1a32] rounded-2xl sm:rounded-3xl flex items-center justify-center text-gray-300 mx-auto mb-4 sm:mb-6">
              <IconFileText size={36} />
            </div>
            <h3 className="text-lg sm:text-xl font-black text-gray-950">No stories found</h3>
            <p className="text-gray-400 font-medium text-xs sm:text-sm mt-1 px-4">
              {search || statusFilter !== "All" ? "Try adjusting your search or filters." : "Create your first post to get started."}
            </p>
          </div>
        ) : (
        <div className="space-y-4 sm:space-y-6">
          {filtered.map((blog, i) => {
            const tags = getTags(blog.tags);
            const views = (viewCounts && typeof viewCounts[blog.id] === "number") ? viewCounts[blog.id] : 0;
            const likes = (likeCounts && typeof likeCounts[blog.id] === "number") ? likeCounts[blog.id] : 0;

            return (
              <motion.div 
                key={blog.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.05 }}
                className="bg-white dark:bg-[#131326] p-4 sm:p-8 rounded-2xl sm:rounded-[2.5rem] border border-gray-200 dark:border-gray-800 hover:border-blue-200 transition-all group flex flex-col md:flex-row md:items-center justify-between gap-5 sm:gap-8"
              >
                <div className="space-y-3 sm:space-y-4 flex-1 min-w-0">
                  <div className="flex items-center gap-3 sm:gap-4">
                    <span className={`text-[9px] sm:text-[10px] font-black uppercase tracking-widest px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg sm:rounded-xl border ${
                      blog.status === 'Published' ? 'text-green-600 border-green-200 bg-green-50' : 'text-orange-600 border-orange-200 bg-orange-50'
                    }`}>
                      {blog.status || "Draft"}
                    </span>
                    <span className="text-[9px] sm:text-[10px] font-black text-blue-500 uppercase tracking-widest">{blog.category || "General"}</span>
                  </div>
                  
                  <h3 className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white group-hover:text-blue-600 dark:text-blue-400 transition-colors max-w-2xl leading-tight truncate">
                    {blog.title || "Untitled Story"}
                  </h3>
                  
                  <div className="flex flex-wrap items-center gap-4 sm:gap-8 text-xs font-black text-gray-400 uppercase tracking-widest">
                    <span className="flex items-center gap-2">{blog.author || "Unknown"}</span>
                    <span className="flex items-center gap-2">{formatDate(blog.created_at)}</span>
                    <span className="flex items-center gap-2 text-blue-500/50">{blog.read_time || "1 min read"}</span>
                    <span className="flex items-center gap-1.5 text-green-600">
                      <IconEye size={12} />
                      {views.toLocaleString()} view{views !== 1 ? "s" : ""}
                    </span>
                    <span className="flex items-center gap-1.5 text-pink-500">
                      <IconThumbUp size={12} />
                      {likes.toLocaleString()} like{likes !== 1 ? "s" : ""}
                    </span>
                  </div>

                  {tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {tags.map((tag, tagIndex) => (
                        <span key={`${tag}-${tagIndex}`} className="inline-block bg-blue-50 dark:bg-blue-950/40 text-blue-500 rounded-lg px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 sm:gap-3 border-t pt-4 md:border-t-0 md:pt-0 md:border-l md:border-gray-100 dark:border-transparent md:pl-8 shrink-0">
                  <Link href={`/analytics/${blog.id}`} className="p-2.5 sm:p-4 text-gray-400 hover:text-green-600 hover:bg-green-50 dark:bg-green-950/40 transition-all rounded-xl sm:rounded-2xl" title="Analytics">
                    <IconChartBar size={20} />
                  </Link>
                  <Link href={`/blogs/new?edit=${blog.id}`} className="p-2.5 sm:p-4 text-gray-400 hover:text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:bg-blue-950/40 transition-all rounded-xl sm:rounded-2xl" title="Edit">
                    <IconEdit size={20} />
                  </Link>
                  <button 
                    onClick={() => {
                      const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://speui.org').replace(/\/$/, '');
                      const url = `${siteUrl}/blog/${blog.slug || blog.id}`;
                      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
                        navigator.clipboard.writeText(url).catch(() => {});
                      }
                      setCopiedId(blog.id);
                      setTimeout(() => setCopiedId(null), 2000);
                    }} 
                    className={`p-2.5 sm:p-4 transition-all rounded-xl sm:rounded-2xl ${copiedId === blog.id ? 'text-green-600 bg-green-50' : 'text-gray-400 hover:text-blue-600 hover:bg-blue-50'}`} 
                    title="Copy Link"
                  >
                    {copiedId === blog.id ? <IconCheck size={20} /> : <IconLink size={20} />}
                  </button>
                  <button onClick={() => handleDelete(blog.id)} className="p-2.5 sm:p-4 text-gray-400 hover:text-red-600 dark:text-red-400 hover:bg-red-50 dark:bg-red-950/40 transition-all rounded-xl sm:rounded-2xl" title="Delete">
                    <IconTrash size={20} />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
        )}
      </motion.div>
    </div>
  );
}

"use client";

import { useState, useEffect } from "react";
import { showAlert } from "@/components/CustomDialog";
import { motion, AnimatePresence } from "framer-motion";
import { 
  IconUpload, 
  IconSearch, 
  IconFilter, 
  IconDotsVertical, 
  IconPhoto, 
  IconX, 
  IconCheck, 
  IconTrash, 
  IconDownload,
  IconPlus,
  IconLayoutGrid,
  IconList,
  IconFolderPlus,
  IconTag,
  IconLoader2
} from "@tabler/icons-react";

interface MediaFile {
  id: string;
  name: string;
  url: string;
  size: string;
  type: string;
  tags: string[];
  file_group: string;
  created_at: string;
}

export default function MediaLibraryPage() {
  const [files, setFiles] = useState<MediaFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedGroup, setSelectedGroup] = useState("All");
  const [isUploading, setIsUploading] = useState(false);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  const groups = ["All", "Events", "Team", "Blog Assets", "Manuals"];

  useEffect(() => {
    fetchFiles();
  }, []);

  const fetchFiles = async () => {
    try {
      const res = await fetch("/api/media");
      if (res.ok) {
        const data = await res.json();
        setFiles(data.map((f: any) => ({
          ...f,
          tags: f.tags || [],
          file_group: f.file_group || "All"
        })));
      }
    } catch {} finally { setLoading(false); }
  };

  const filteredFiles = files.filter(file => {
    const matchesSearch = file.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          file.tags.some(t => t.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesGroup = selectedGroup === "All" || file.file_group === selectedGroup;
    return matchesSearch && matchesGroup;
  });

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const uploadedFiles = e.target.files;
    if (!uploadedFiles) return;

    if (uploadedFiles.length > 5) {
      await showAlert("Please upload a maximum of 5 files at once.");
      return;
    }

    setIsUploading(true);
    try {
      for (const file of Array.from(uploadedFiles)) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("file_group", selectedGroup === "All" ? "General" : selectedGroup);
        const res = await fetch("/api/media", { method: "POST", body: fd });
        if (res.ok) {
          const data = await res.json();
          // API returns an array; take first item if array, otherwise use as-is
          const newFile = Array.isArray(data) ? data[0] : data;
          if (newFile) setFiles(prev => [{ ...newFile, tags: newFile.tags || [], file_group: newFile.file_group || "General" }, ...prev]);
        }
      }
    } catch {} finally { setIsUploading(false); e.target.value = ""; }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/media/${id}`, { method: "DELETE" });
      if (res.ok) setFiles(files.filter(f => f.id !== id));
    } catch {}
  };

  const formatDate = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  if (loading) return (
    <div className="p-4 sm:p-6 lg:p-12 flex items-center justify-center min-h-[60vh]">
      <IconLoader2 className="animate-spin text-blue-600 dark:text-blue-400" size={32} />
    </div>
  );

  return (
    <div className="p-4 sm:p-6 lg:p-12">
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-7xl mx-auto"
      >
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8 sm:mb-12">
          <div>
            <h2 className="text-3xl sm:text-4xl font-black text-gray-950 tracking-tight">Media Library</h2>
            <p className="text-gray-500 font-bold text-sm sm:text-base mt-1 sm:mt-2">Manage your assets, images and documents.</p>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="flex bg-gray-100 dark:bg-gray-800 p-1 rounded-xl sm:rounded-2xl">
              <button 
                onClick={() => setViewMode("grid")}
                className={`p-2 rounded-lg sm:rounded-xl transition-all ${viewMode === "grid" ? "bg-white dark:bg-[#131326] text-blue-600 dark:text-blue-400 shadow-sm" : "text-gray-400 hover:text-gray-600 dark:text-gray-400"}`}
              >
                <IconLayoutGrid size={18} />
              </button>
              <button 
                onClick={() => setViewMode("list")}
                className={`p-2 rounded-lg sm:rounded-xl transition-all ${viewMode === "list" ? "bg-white dark:bg-[#131326] text-blue-600 dark:text-blue-400 shadow-sm" : "text-gray-400 hover:text-gray-600 dark:text-gray-400"}`}
              >
                <IconList size={18} />
              </button>
            </div>
            
            <label className="flex-1 sm:flex-none justify-center bg-blue-600 hover:bg-blue-700 text-white px-5 sm:px-8 py-3.5 sm:py-4 rounded-xl sm:rounded-[2rem] font-black text-xs uppercase tracking-widest shadow-xl shadow-blue-500/20 transition-all flex items-center gap-3 cursor-pointer">
              <IconUpload size={18} />
              {isUploading ? "Uploading..." : "Upload Media"}
              <input type="file" multiple onChange={handleUpload} className="hidden" accept="image/*,application/pdf" />
            </label>
          </div>
        </header>

        {/* Filters & Search */}
        <div className="bg-white dark:bg-[#131326] p-4 sm:p-6 rounded-2xl sm:rounded-[2.5rem] border border-gray-100 dark:border-transparent shadow-sm mb-8 sm:mb-12 flex flex-col md:flex-row gap-4 sm:gap-6 items-center">
          <div className="flex-1 relative w-full">
            <IconSearch className="absolute left-5 sm:left-6 top-1/2 -translate-y-1/2 text-gray-300" size={18} />
            <input 
              type="text" 
              placeholder="Search by name or tags..." 
              className="w-full bg-gray-50 dark:bg-[#1a1a32] border-none rounded-2xl sm:rounded-3xl pl-12 sm:pl-14 pr-4 sm:pr-6 py-3.5 sm:py-4 font-bold text-sm focus:ring-2 focus:ring-blue-500/10 placeholder-gray-300 transition-all text-gray-900 dark:text-white outline-none"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          
          <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto pb-2 md:pb-0 scrollbar-hide">
             {groups.map(group => (
               <button
                key={group}
                onClick={() => setSelectedGroup(group)}
                className={`px-4 sm:px-6 py-2.5 sm:py-3 rounded-xl sm:rounded-2xl font-black text-[10px] uppercase tracking-widest transition-all whitespace-nowrap ${selectedGroup === group ? "bg-blue-600 text-white shadow-lg shadow-blue-500/20" : "bg-gray-50 dark:bg-[#1a1a32] text-gray-400 hover:bg-gray-100 dark:bg-gray-800"}`}
               >
                 {group}
               </button>
             ))}
          </div>
        </div>

        {/* Media Grid */}
        <div className={viewMode === "grid" ? "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 sm:gap-8" : "space-y-4"}>
          <AnimatePresence mode="popLayout">
            {filteredFiles.map((file, i) => (
              <motion.div
                layout
                key={file.id}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ delay: i * 0.05 }}
                className={`group bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2.5rem] border border-gray-50 shadow-sm overflow-hidden hover:shadow-xl hover:shadow-blue-500/5 transition-all duration-500 ${viewMode === "list" ? "flex items-center p-4 gap-4 sm:gap-6" : ""}`}
              >
                <div className={`${viewMode === "grid" ? "aspect-[4/3] w-full" : "w-16 h-16 sm:w-20 sm:h-20 rounded-xl sm:rounded-2xl shrink-0"} relative overflow-hidden bg-gray-100`}>
                  {file.type.startsWith("image") ? (
                    <img src={file.url} alt={file.name} className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-gray-300">
                      <IconPhoto size={32} />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-blue-900/40 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 sm:gap-3">
                    <a href={file.url} download className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-white dark:bg-[#131326] text-blue-600 dark:text-blue-400 flex items-center justify-center hover:scale-110 transition-transform"><IconDownload size={16} /></a>
                    <button onClick={() => handleDelete(file.id)} className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-white dark:bg-[#131326] text-red-600 dark:text-red-400 flex items-center justify-center hover:scale-110 transition-transform"><IconTrash size={16} /></button>
                  </div>
                </div>

                <div className={`p-4 sm:p-6 ${viewMode === "list" ? "flex-1 p-0 flex items-center justify-between" : ""}`}>
                  <div className={viewMode === "list" ? "" : "mb-3 sm:mb-4"}>
                    <p className="text-sm font-black text-gray-950 truncate group-hover:text-blue-600 dark:text-blue-400 transition-colors uppercase tracking-tight">{file.name}</p>
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mt-1">{file.size} • {formatDate(file.created_at)}</p>
                  </div>

                  <div className="flex flex-wrap gap-1.5 sm:gap-2">
                    {file.tags.map(tag => (
                      <span key={tag} className="px-2.5 sm:px-3 py-0.5 sm:py-1 bg-gray-50 dark:bg-[#1a1a32] text-[9px] font-black text-gray-400 uppercase tracking-widest rounded-lg border border-gray-100 dark:border-transparent flex items-center gap-1">
                        <IconTag size={8} />
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        {filteredFiles.length === 0 && (
          <div className="text-center py-16 sm:py-24 bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[3rem] border-2 border-dashed border-gray-100 dark:border-transparent">
            <div className="w-16 h-16 sm:w-20 sm:h-20 bg-gray-50 dark:bg-[#1a1a32] rounded-2xl sm:rounded-3xl flex items-center justify-center text-gray-300 mx-auto mb-4 sm:mb-6">
              <IconPhoto size={36} />
            </div>
            <h3 className="text-lg sm:text-xl font-black text-gray-950">No assets found</h3>
            <p className="text-gray-400 font-medium text-xs sm:text-sm mt-1">Try adjusting your search or filters.</p>
          </div>
        )}
      </motion.div>
    </div>
  );
}

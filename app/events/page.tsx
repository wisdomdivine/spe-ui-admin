"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import { 
  IconPlus, 
  IconSearch, 
  IconFilter, 
  IconCalendar, 
  IconMapPin, 
  IconClock, 
  IconBrandYoutube, 
  IconPhoto, 
  IconDotsVertical, 
  IconX, 
  IconCirclePlus, 
  IconLink, 
  IconChevronRight, 
  IconTrash, 
  IconEdit, 
  IconCheck, 
  IconLoader2, 
  IconUsers 
} from "@tabler/icons-react";
import MediaPickerModal from "@/components/cms/MediaPickerModal";

interface Event {
  id: string;
  title: string;
  date: string;
  time: string;
  location: string;
  image_url: string | null;
  youtube_url?: string | null;
  event_link?: string | null;
  status: "Upcoming" | "Ongoing" | "Draft" | "Completed";
  description: string;
  is_registration_open?: boolean;
}

export default function EventsPage() {
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  
  const [formData, setFormData] = useState({
    title: "",
    date: "",
    time: "",
    location: "",
    image_url: "",
    youtube_url: "",
    event_link: "",
    status: "Upcoming" as "Upcoming" | "Ongoing" | "Draft" | "Completed",
    description: "",
    is_registration_open: true,
  });

  const resetForm = () => {
    setFormData({ title: "", date: "", time: "", location: "", image_url: "", youtube_url: "", event_link: "", status: "Upcoming", description: "", is_registration_open: true });
    setEditingId(null);
    setFormError("");
  };

  useEffect(() => {
    fetchEvents();
  }, []);

  const fetchEvents = async () => {
    try {
      const res = await fetch("/api/events");
      if (res.ok) setEvents(await res.json());
    } catch {} finally { setLoading(false); }
  };

  const handleToggleRegistration = async (event: Event) => {
    const current = event.is_registration_open !== false;
    const next = !current;
    setTogglingId(event.id);
    
    // Optimistic UI update
    setEvents(prev => prev.map(e => e.id === event.id ? { ...e, is_registration_open: next } : e));

    try {
      const res = await fetch(`/api/events/${event.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_registration_open: next }),
      });
      if (!res.ok) {
        // Revert on error
        setEvents(prev => prev.map(e => e.id === event.id ? { ...e, is_registration_open: current } : e));
      }
    } catch {
      // Revert on error
      setEvents(prev => prev.map(e => e.id === event.id ? { ...e, is_registration_open: current } : e));
    } finally {
      setTogglingId(null);
    }
  };

  const handleMediaSelect = (file: any) => {
    setFormData({ ...formData, image_url: file.url });
    setShowMediaPicker(false);
  };

  const handleCreateEvent = async () => {
    if (!formData.title || !formData.date) {
      setFormError("Please provide both an event title and a date.");
      return;
    }
    setFormError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setEvents([data, ...events]);
        setShowCreateModal(false);
        resetForm();
      } else {
        setFormError(data.error || "Failed to create event");
      }
    } catch (err: any) {
      setFormError(err.message || "Network error");
    } finally { setSubmitting(false); }
  };

  const handleEditEvent = async () => {
    if (!editingId || !formData.title || !formData.date) {
      setFormError("Please provide both an event title and a date.");
      return;
    }
    setFormError("");
    setSubmitting(true);
    try {
      const res = await fetch(`/api/events/${editingId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setEvents(events.map(e => e.id === editingId ? data : e));
        setShowCreateModal(false);
        resetForm();
      } else {
        setFormError(data.error || "Failed to update event");
      }
    } catch (err: any) {
      setFormError(err.message || "Network error");
    } finally { setSubmitting(false); }
  };

  const openEditModal = (event: Event) => {
    setFormData({
      title: event.title,
      date: event.date,
      time: event.time || "",
      location: event.location || "",
      image_url: event.image_url || "",
      youtube_url: event.youtube_url || "",
      event_link: event.event_link || "",
      status: event.status,
      description: event.description || "",
      is_registration_open: event.is_registration_open !== false,
    });
    setEditingId(event.id);
    setShowCreateModal(true);
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/events/${id}`, { method: "DELETE" });
      if (res.ok) setEvents(events.filter(e => e.id !== id));
    } catch {}
  };

  const filteredEvents = events.filter(e => 
    e.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
    (e.location || "").toLowerCase().includes(searchQuery.toLowerCase())
  );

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
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 sm:gap-8 mb-8 sm:mb-16">
          <div>
            <h2 className="text-3xl sm:text-4xl font-black text-gray-950 tracking-tight">Events Hub</h2>
            <p className="text-gray-500 font-bold mt-1 sm:mt-2 text-sm sm:text-base">Create, manage and broadcast chapter events.</p>
          </div>

          <button 
            onClick={() => setShowCreateModal(true)}
            className="w-full sm:w-auto justify-center bg-blue-600 hover:bg-blue-700 text-white px-6 sm:px-8 py-3.5 sm:py-4 rounded-2xl sm:rounded-[2rem] font-black text-xs uppercase tracking-widest shadow-xl shadow-blue-500/20 transition-all flex items-center gap-3 shrink-0"
          >
            <IconCirclePlus size={18} />
            Create Event
          </button>
        </header>

        {/* Search bar */}
        <div className="bg-white dark:bg-[#131326] p-4 sm:p-6 rounded-2xl sm:rounded-[2.5rem] border border-gray-100 dark:border-transparent shadow-sm mb-8 sm:mb-12 flex flex-col md:flex-row gap-4 sm:gap-6 items-center">
          <div className="flex-1 relative w-full">
            <IconSearch className="absolute left-4 sm:left-6 top-1/2 -translate-y-1/2 text-gray-300" size={18} />
            <input 
              type="text" 
              placeholder="Search events by title or location..." 
              className="w-full bg-gray-50 dark:bg-[#1a1a32] border-none rounded-2xl sm:rounded-3xl pl-11 sm:pl-14 pr-4 sm:pr-6 py-3.5 sm:py-4 font-bold text-sm focus:ring-2 focus:ring-blue-500/10 placeholder-gray-300 outline-none"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {/* Events Grid */}
        {filteredEvents.length === 0 ? (
          <div className="text-center py-24 bg-white dark:bg-[#131326] rounded-[3rem] border-2 border-dashed border-gray-100 dark:border-transparent">
            <div className="w-20 h-20 bg-gray-50 dark:bg-[#1a1a32] rounded-3xl flex items-center justify-center text-gray-300 mx-auto mb-6">
              <IconCalendar size={40} />
            </div>
            <h3 className="text-xl font-black text-gray-950">No events found</h3>
            <p className="text-gray-400 font-medium mt-1">
              {searchQuery ? "Try adjusting your search." : "Create your first event to get started."}
            </p>
          </div>
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8">
          <AnimatePresence mode="popLayout">
            {filteredEvents.map((event, i) => (
              <motion.div
                layout
                key={event.id}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ delay: i * 0.05 }}
                className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[3rem] border border-gray-50 shadow-sm overflow-hidden flex flex-col sm:flex-row group hover:shadow-2xl hover:shadow-blue-500/5 transition-all duration-500"
              >
                <div className="sm:w-1/2 aspect-video sm:aspect-auto relative overflow-hidden bg-gray-100 dark:bg-gray-800 min-h-[180px]">
                  <img src={event.image_url || '/placeholder.png'} alt={event.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" />
                  <div className="absolute top-4 sm:top-6 left-4 sm:left-6">
                    <span className={`px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-lg ${
                      event.status === "Upcoming" ? "bg-green-50 dark:bg-green-950/400 text-white" :
                      event.status === "Ongoing" ? "bg-blue-50 dark:bg-blue-950/400 text-white" :
                      event.status === "Draft" ? "bg-orange-50 dark:bg-orange-950/400 text-white" : "bg-gray-50 dark:bg-[#1a1a32]0 text-white"
                    }`}>
                      {event.status}
                    </span>
                  </div>
                </div>

                <div className="p-5 sm:p-8 sm:w-1/2 flex flex-col justify-between">
                  <div className="space-y-4">
                    <h3 className="text-lg sm:text-xl font-black text-gray-950 leading-tight uppercase tracking-tight">{event.title}</h3>
                    
                    <div className="space-y-2">
                      <div className="flex items-center gap-3 text-gray-500 font-bold text-xs uppercase tracking-wider">
                        <IconCalendar size={14} className="text-blue-500" />
                        {event.date}
                      </div>
                      <div className="flex items-center gap-3 text-gray-500 font-bold text-xs uppercase tracking-wider">
                        <IconMapPin size={14} className="text-blue-500" />
                        {event.location}
                      </div>
                      {event.youtube_url && (
                        <div className="flex items-center gap-3 text-red-500 font-bold text-xs uppercase tracking-wider">
                          <IconBrandYoutube size={14} />
                          YouTube Link Added
                        </div>
                      )}
                      {event.event_link && (
                        <div className="flex items-center gap-3 text-blue-500 font-bold text-xs uppercase tracking-wider">
                          <IconLink size={14} />
                          Event Link
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-3 pt-5 sm:pt-6 mt-5 sm:mt-6 border-t border-gray-50">
                    {/* Registration Status & Instant Toggle */}
                    <div className="bg-gray-50 dark:bg-[#1a1a32]/90 rounded-2xl p-3 sm:p-3.5 border border-gray-100 dark:border-transparent flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          event.is_registration_open !== false ? "bg-emerald-50 dark:bg-emerald-950/400 animate-pulse" : "bg-amber-50 dark:bg-amber-950/400"
                        }`} />
                        <div className="min-w-0">
                          <p className="text-[10px] font-black uppercase tracking-wider text-gray-900 dark:text-white truncate">
                            Registration: {event.is_registration_open !== false ? "Open" : "Closed"}
                          </p>
                          <p className="text-[9px] font-medium text-gray-400 truncate">
                            {event.is_registration_open !== false ? "Accepting form signups" : "Registration form closed"}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={togglingId === event.id}
                        onClick={() => handleToggleRegistration(event)}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-50 ${
                          event.is_registration_open !== false ? "bg-emerald-50 dark:bg-emerald-950/400" : "bg-gray-300"
                        }`}
                        title={event.is_registration_open !== false ? "Click to close registration" : "Click to open registration"}
                      >
                        <span className="sr-only">Toggle registration</span>
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out flex items-center justify-center ${
                            event.is_registration_open !== false ? "translate-x-5" : "translate-x-0"
                          }`}
                        >
                          {togglingId === event.id && (
                            <IconLoader2 size={10} className="animate-spin text-gray-500" />
                          )}
                        </span>
                      </button>
                    </div>

                    <Link
                      href={`/events/registrations?event=${encodeURIComponent(event.title)}`}
                      className="w-full bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 text-blue-600 dark:text-blue-400 font-black text-[10px] uppercase tracking-widest py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition-all"
                    >
                      <IconUsers size={14} />
                      View Registrations
                    </Link>

                    <div className="flex items-center justify-between">
                      <button onClick={() => openEditModal(event)} className="text-blue-600 dark:text-blue-400 font-black text-[10px] uppercase tracking-widest flex items-center gap-2 hover:gap-3 transition-all">
                        Edit Event <IconChevronRight size={14} />
                      </button>
                      <div className="flex gap-2">
                        <button onClick={() => openEditModal(event)} className="p-2.5 sm:p-3 text-gray-400 hover:text-blue-600 dark:text-blue-400 transition-colors bg-gray-50 dark:bg-[#1a1a32] rounded-xl"><IconEdit size={14} /></button>
                        <button onClick={() => handleDelete(event.id)} className="p-2.5 sm:p-3 text-gray-400 hover:text-red-600 dark:text-red-400 transition-colors bg-gray-50 dark:bg-[#1a1a32] rounded-xl"><IconTrash size={14} /></button>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        )}
      </motion.div>

      {/* Creation Modal */}
      <AnimatePresence>
        {showCreateModal && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => { setShowCreateModal(false); resetForm(); }}
              className="absolute inset-0 bg-blue-950/40 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative bg-white dark:bg-[#131326] w-full max-w-2xl rounded-2xl sm:rounded-[3.5rem] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="p-5 sm:p-8 sm:p-10 border-b border-gray-50 flex items-center justify-between bg-white dark:bg-[#131326] sticky top-0 z-10 transition-colors">
                <div>
                  <h2 className="text-xl sm:text-2xl font-black text-gray-950">{editingId ? 'Edit Event' : 'Create New Event'}</h2>
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mt-1">{editingId ? 'Update event details' : 'Set the stage for your next session'}</p>
                </div>
                <button onClick={() => { setShowCreateModal(false); resetForm(); }} className="w-9 sm:w-10 h-9 sm:h-10 rounded-xl bg-gray-50 dark:bg-[#1a1a32] flex items-center justify-center text-gray-400 hover:text-gray-950 transition-colors"><IconX size={18} /></button>
              </div>

              <div className="p-5 sm:p-8 sm:p-10 overflow-y-auto space-y-6 sm:space-y-8 scrollbar-hide">
                {/* Image Picker Trigger */}
                <div className="space-y-3">
                  <label className="text-[10px] font-black uppercase text-gray-400 tracking-widest">Header Image</label>
                  <div 
                    onClick={() => setShowMediaPicker(true)}
                    className="w-full h-40 sm:h-48 rounded-2xl sm:rounded-[2rem] border-2 border-dashed border-gray-100 dark:border-transparent bg-gray-50 dark:bg-[#1a1a32] flex items-center justify-center overflow-hidden cursor-pointer hover:bg-white dark:bg-[#131326] hover:border-blue-200 transition-all group"
                  >
                    {formData.image_url ? (
                      <img src={formData.image_url} alt="Preview" className="w-full h-full object-cover" />
                    ) : (
                      <div className="text-center">
                        <IconPhoto className="mx-auto text-gray-300 mb-2 group-hover:text-blue-500 transition-colors" size={32} />
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Pick from Library</p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                  <div className="space-y-2 sm:space-y-3">
                    <label className="text-[10px] font-black uppercase text-gray-400 tracking-widest">Event Title</label>
                    <input 
                      type="text" 
                      placeholder="e.g. Innovation Summit" 
                      className="w-full bg-gray-50 dark:bg-[#1a1a32] border-none rounded-xl sm:rounded-2xl px-4 sm:px-6 py-3.5 sm:py-4 font-bold text-sm focus:ring-2 focus:ring-blue-500/10 placeholder-gray-300 outline-none"
                      value={formData.title}
                      onChange={e => setFormData({...formData, title: e.target.value})}
                    />
                  </div>
                  <div className="space-y-2 sm:space-y-3">
                    <label className="text-[10px] font-black uppercase text-gray-400 tracking-widest">YouTube Link (Optional)</label>
                    <div className="relative">
                      <IconBrandYoutube className="absolute left-4 sm:left-6 top-1/2 -translate-y-1/2 text-red-400" size={16} />
                      <input 
                        type="text" 
                        placeholder="https://..." 
                        className="w-full bg-gray-50 dark:bg-[#1a1a32] border-none rounded-xl sm:rounded-2xl pl-11 sm:pl-14 pr-4 sm:pr-6 py-3.5 sm:py-4 font-bold text-sm focus:ring-2 focus:ring-blue-500/10 placeholder-gray-300 outline-none"
                        value={formData.youtube_url}
                        onChange={e => setFormData({...formData, youtube_url: e.target.value})}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2 sm:space-y-3">
                  <label className="text-[10px] font-black uppercase text-gray-400 tracking-widest">Event Link (Optional)</label>
                  <div className="relative">
                    <IconLink className="absolute left-4 sm:left-6 top-1/2 -translate-y-1/2 text-blue-400" size={16} />
                    <input 
                      type="text" 
                      placeholder="https://... (registration / event page)" 
                      className="w-full bg-gray-50 dark:bg-[#1a1a32] border-none rounded-xl sm:rounded-2xl pl-11 sm:pl-14 pr-4 sm:pr-6 py-3.5 sm:py-4 font-bold text-sm focus:ring-2 focus:ring-blue-500/10 placeholder-gray-300 outline-none"
                      value={formData.event_link}
                      onChange={e => setFormData({...formData, event_link: e.target.value})}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                  <div className="space-y-2 sm:space-y-3">
                    <label className="text-[10px] font-black uppercase text-gray-400 tracking-widest">Date</label>
                    <input 
                      type="date" 
                      className="w-full bg-gray-50 dark:bg-[#1a1a32] border-none rounded-xl sm:rounded-2xl px-4 sm:px-6 py-3.5 sm:py-4 font-bold text-sm focus:ring-2 focus:ring-blue-500/10 outline-none"
                      value={formData.date}
                      onChange={e => setFormData({...formData, date: e.target.value})}
                    />
                  </div>
                  <div className="space-y-2 sm:space-y-3">
                    <label className="text-[10px] font-black uppercase text-gray-400 tracking-widest">Location</label>
                    <input 
                      type="text" 
                      placeholder="e.g. Conference Hall / Zoom" 
                      className="w-full bg-gray-50 dark:bg-[#1a1a32] border-none rounded-xl sm:rounded-2xl px-4 sm:px-6 py-3.5 sm:py-4 font-bold text-sm focus:ring-2 focus:ring-blue-500/10 placeholder-gray-300 outline-none"
                      value={formData.location}
                      onChange={e => setFormData({...formData, location: e.target.value})}
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <label className="text-[10px] font-black uppercase text-gray-400 tracking-widest">Status</label>
                  <div className="flex flex-wrap gap-2 sm:gap-3">
                    {(["Upcoming", "Ongoing", "Draft", "Completed"] as const).map(s => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setFormData({...formData, status: s})}
                        className={`flex-1 min-w-[75px] py-2.5 sm:py-3 rounded-xl sm:rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all ${
                          formData.status === s
                            ? s === 'Upcoming' ? 'bg-green-500 text-white shadow-lg shadow-green-500/20'
                            : s === 'Ongoing' ? 'bg-blue-500 text-white shadow-lg shadow-blue-500/20'
                            : s === 'Draft' ? 'bg-orange-500 text-white shadow-lg shadow-orange-500/20'
                            : 'bg-gray-700 text-white shadow-lg shadow-gray-500/20'
                          : 'bg-gray-50 text-gray-400 hover:bg-gray-100'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Registration Open/Closed Toggle */}
                <div className="p-4 sm:p-5 bg-gray-50 dark:bg-[#1a1a32] rounded-2xl border border-gray-100 dark:border-transparent flex items-center justify-between gap-4">
                  <div>
                    <label className="text-[10px] font-black uppercase text-gray-900 dark:text-white tracking-widest block">
                      Registration Form
                    </label>
                    <p className="text-xs font-medium text-gray-500 mt-1">
                      {formData.is_registration_open ? "Registration is open and accepting new attendees." : "Registration is closed (closed screen will be displayed to visitors)."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, is_registration_open: !formData.is_registration_open })}
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                      formData.is_registration_open ? "bg-emerald-50 dark:bg-emerald-950/400" : "bg-gray-300"
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                        formData.is_registration_open ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                <div className="space-y-2 sm:space-y-3">
                  <label className="text-[10px] font-black uppercase text-gray-400 tracking-widest">Short Description</label>
                  <textarea 
                    rows={4} 
                    placeholder="Provide context for attendees..." 
                    className="w-full bg-gray-50 dark:bg-[#1a1a32] border-none rounded-2xl sm:rounded-[2rem] px-4 sm:px-6 py-3.5 sm:py-4 font-bold text-sm focus:ring-2 focus:ring-blue-500/10 placeholder-gray-300 resize-none outline-none"
                    value={formData.description}
                    onChange={e => setFormData({...formData, description: e.target.value})}
                  />
                </div>
              </div>

              <div className="p-5 sm:p-8 sm:p-10 border-t border-gray-50 bg-white dark:bg-[#131326] sticky bottom-0">
                {formError && (
                  <div className="mb-4 p-3.5 bg-red-50 dark:bg-red-950/40 border border-red-200 rounded-xl text-red-600 dark:text-red-400 text-xs font-bold flex items-center gap-2">
                    <IconX size={16} className="shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}
                <button 
                  onClick={editingId ? handleEditEvent : handleCreateEvent}
                  disabled={submitting}
                  className="w-full bg-gray-950 text-white py-4 sm:py-5 rounded-2xl sm:rounded-[2rem] font-black text-xs uppercase tracking-[0.2em] shadow-2xl transition-all hover:bg-gray-800 flex items-center justify-center gap-3 disabled:opacity-50"
                >
                  {submitting ? (editingId ? 'Updating...' : 'Creating...') : (editingId ? 'Save Changes' : 'Confirm & Broadcast Event')}
                  {!submitting && <IconCheck size={16} />}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <MediaPickerModal 
        isOpen={showMediaPicker}
        onClose={() => setShowMediaPicker(false)}
        onSelect={handleMediaSelect}
      />
    </div>
  );
}


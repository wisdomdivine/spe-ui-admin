"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { 
  IconCheck, 
  IconUpload, 
  IconPhoto, 
  IconExternalLink, 
  IconRotate2, 
  IconDeviceFloppy, 
  IconLoader2, 
  IconSparkles, 
  IconX, 
  IconInfoCircle,
  IconFileTypePdf,
  IconPalette,
  IconFileText
} from "@tabler/icons-react";
import { showAlert, showConfirm } from "@/components/CustomDialog";
import MediaPickerModal from "@/components/cms/MediaPickerModal";

interface BrandingProfile {
  id: string;
  organization_name: string;
  organization_acronym: string;
  organization_full_name: string;
  logo_url: string;
  cobranding_title: string;
  hero_title: string;
  hero_description: string;
  portal_badge: string;
  auth_badge: string;
  faculty_name: string;
  electoral_commission_name?: string;
  email_sender_name?: string;
  hide_completed_elections?: boolean;
  pdf_header_title?: string;
  pdf_commission_title?: string;
  pdf_institution_title?: string;
  pdf_primary_color?: string;
  pdf_watermark_url?: string;
}

const DEFAULT_BRANDING: BrandingProfile = {
  id: "default",
  organization_name: "Guest Electoral Session",
  organization_acronym: "Guest",
  organization_full_name: "Guest Electoral Session, University of Ibadan",
  logo_url: "/guest-logo.svg",
  cobranding_title: "SPE UI x Guest",
  hero_title: "Guest Voting,\nSecure & Direct.",
  hero_description: "Official guest electoral portal provided in collaboration with partner organizations and student associations, University of Ibadan.",
  portal_badge: "Official Guest Electoral Portal",
  auth_badge: "Guest Voter Verification",
  faculty_name: "Guest Session",
  electoral_commission_name: "",
  email_sender_name: "SEMS",
  hide_completed_elections: false,
  pdf_header_title: "",
  pdf_commission_title: "INDEPENDENT ELECTORAL COMMISSION",
  pdf_institution_title: "UNIVERSITY OF IBADAN",
  pdf_primary_color: "#B40F69",
  pdf_watermark_url: "",
};

const PDF_COLOR_SWATCHES = [
  { name: "AFAS Magenta", hex: "#B40F69" },
  { name: "SPE Blue", hex: "#1E40AF" },
  { name: "Emerald Green", hex: "#059669" },
  { name: "Royal Violet", hex: "#7C3AED" },
  { name: "Amber Gold", hex: "#D97706" },
  { name: "Midnight Slate", hex: "#0F172A" },
];

export default function GuestProfilePage() {
  const [profile, setProfile] = useState<BrandingProfile>(DEFAULT_BRANDING);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingWatermark, setUploadingWatermark] = useState(false);
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [showWatermarkMediaPicker, setShowWatermarkMediaPicker] = useState(false);
  const [previewTab, setPreviewTab] = useState<"portal" | "pdf">("portal");
  const [pdfPreviewPage, setPdfPreviewPage] = useState<1 | 2>(1);
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    try {
      const res = await fetch("/api/guest/profile");
      if (res.ok) {
        const data = await res.json();
        setProfile(data);
      }
    } catch {
      // fallback to default
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (field: keyof BrandingProfile, value: string) => {
    setProfile((prev) => ({ ...prev, [field]: value }));
    setSaveSuccess(false);
  };

  const handleAutoFillFromAcronym = () => {
    const acronym = profile.organization_acronym.trim() || "GUEST";
    setProfile((prev) => ({
      ...prev,
      cobranding_title: `SPE UI x ${acronym}`,
      portal_badge: `Official ${acronym} Electoral Portal`,
      auth_badge: `${acronym} Voter Verification`,
    }));
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("file_group", "Logos");

      const res = await fetch("/api/guest/media", { method: "POST", body: fd });
      if (res.ok) {
        const data = await res.json();
        const uploaded = Array.isArray(data) ? data[0] : data;
        if (uploaded?.url) {
          handleChange("logo_url", uploaded.url);
        }
      } else {
        await showAlert("Failed to upload logo image.");
      }
    } catch {
      await showAlert("Network error while uploading logo.");
    } finally {
      setUploadingLogo(false);
      e.target.value = "";
    }
  };

  const handleWatermarkUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingWatermark(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("file_group", "Logos");

      const res = await fetch("/api/guest/media", { method: "POST", body: fd });
      if (res.ok) {
        const data = await res.json();
        const uploaded = Array.isArray(data) ? data[0] : data;
        if (uploaded?.url) {
          handleChange("pdf_watermark_url", uploaded.url);
        }
      } else {
        await showAlert("Failed to upload watermark image.");
      }
    } catch {
      await showAlert("Network error while uploading watermark.");
    } finally {
      setUploadingWatermark(false);
      e.target.value = "";
    }
  };

  const handleAutoFillPdfFromOrg = () => {
    const org = (profile.organization_full_name || profile.organization_name || "").toUpperCase().trim();
    if (org) {
      handleChange("pdf_header_title", org);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveSuccess(false);
    try {
      const res = await fetch("/api/guest/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });

      if (res.ok) {
        const updated = await res.json();
        setProfile(updated);
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 4000);
      } else {
        const err = await res.json();
        await showAlert(err.error || "Failed to save profile.");
      }
    } catch {
      await showAlert("Failed to save changes. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    const confirmed = await showConfirm(
      "Are you sure you want to reset all branding settings to defaults?",
      {
        title: "Reset Branding",
        confirmText: "Yes, Reset",
        destructive: true,
      }
    );
    if (!confirmed) return;

    setProfile(DEFAULT_BRANDING);
    setSaveSuccess(false);
  };

  if (loading) {
    return (
      <div className="p-4 sm:p-6 lg:p-12 flex items-center justify-center min-h-[60vh]">
        <IconLoader2 className="animate-spin text-blue-600 dark:text-blue-400" size={32} />
      </div>
    );
  }

  const livePortalUrl = `${process.env.NEXT_PUBLIC_SITE_URL || "https://speui.org"}/programs/guest-electoral-session`;

  return (
    <div className="p-4 sm:p-6 lg:p-12 max-w-7xl mx-auto space-y-8 sm:space-y-10">
      {/* Page Header */}
      <motion.header 
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col md:flex-row md:items-end justify-between gap-6"
      >
        <div>
          <h2 className="text-3xl sm:text-4xl font-black text-gray-950 dark:text-white tracking-tight">
            Guest Profile &amp; Branding
          </h2>
          <p className="text-gray-500 font-bold text-sm sm:text-base mt-1">
            Customize partner logos, co-branding lockup, and public-facing portal copy in real time.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <a
            href={livePortalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 bg-gray-50 dark:bg-[#1a1a32] hover:bg-gray-100 dark:hover:bg-white/5 border border-gray-200 dark:border-transparent text-gray-700 dark:text-gray-200 px-4 sm:px-5 py-3 rounded-xl sm:rounded-2xl font-black text-xs uppercase tracking-wider transition-all"
          >
            <IconExternalLink size={16} />
            Live Portal
          </a>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-2 bg-gray-50 dark:bg-[#1a1a32] hover:bg-gray-100 dark:hover:bg-white/5 border border-gray-200 dark:border-transparent text-gray-600 dark:text-gray-300 px-4 sm:px-5 py-3 rounded-xl sm:rounded-2xl font-black text-xs uppercase tracking-wider transition-all"
          >
            <IconRotate2 size={16} />
            Reset
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-6 sm:px-8 py-3.5 sm:py-4 rounded-xl sm:rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl shadow-blue-500/20 transition-all disabled:opacity-60 cursor-pointer"
          >
            {saving ? (
              <>
                <IconLoader2 size={16} className="animate-spin" /> Saving...
              </>
            ) : saveSuccess ? (
              <>
                <IconCheck size={16} /> Saved!
              </>
            ) : (
              <>
                <IconDeviceFloppy size={16} /> Save Changes
              </>
            )}
          </button>
        </div>
      </motion.header>

      {/* Save Success Banner */}
      <AnimatePresence>
        {saveSuccess && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/40 text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-3 text-sm font-bold shadow-sm"
          >
            <div className="flex items-center gap-2.5">
              <IconCheck size={18} className="text-emerald-600 dark:text-emerald-400" />
              <span>Branding settings updated successfully! Live guest portal is synchronized.</span>
            </div>
            <button
              onClick={() => setSaveSuccess(false)}
              className="text-emerald-600 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-200"
            >
              <IconX size={16} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* Left Column: Form Fields */}
        <div className="lg:col-span-7 space-y-6 sm:space-y-8">
          {/* Section 1: Logo & Partner Identity */}
          <div className="bg-white dark:bg-[#131326] p-6 sm:p-8 rounded-2xl sm:rounded-[2.5rem] border border-gray-100 dark:border-transparent space-y-6">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-4">
              <div>
                <h3 className="text-lg font-black text-gray-900 dark:text-white">
                  Partner Logo &amp; Identity
                </h3>
                <p className="text-xs text-gray-500 font-medium mt-0.5">
                  Customize your guest organization logo and identity here.
                </p>
              </div>
            </div>

            {/* Logo Preview & Upload Controls */}
            <div className="flex flex-col sm:flex-row items-center gap-6 p-4 rounded-2xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-100 dark:border-transparent">
              <div className="w-24 h-24 rounded-2xl bg-white dark:bg-[#0f0f1c] border border-gray-200 dark:border-gray-800 flex items-center justify-center p-2 shrink-0 relative overflow-hidden group shadow-sm">
                {profile.logo_url ? (
                  <img
                    src={profile.logo_url}
                    alt={profile.organization_acronym || "Partner Logo"}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="text-center text-gray-400 text-xs font-bold">No logo</div>
                )}
                {uploadingLogo && (
                  <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                    <IconLoader2 size={20} className="animate-spin text-white" />
                  </div>
                )}
              </div>

              <div className="flex-1 space-y-2.5 w-full">
                <div className="flex flex-wrap gap-2">
                  <label className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer transition-colors shadow-sm">
                    <IconUpload size={14} />
                    {uploadingLogo ? "Uploading..." : "Upload Logo"}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      disabled={uploadingLogo}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowMediaPicker(true)}
                    className="flex items-center gap-2 bg-white dark:bg-[#131326] border border-gray-200 dark:border-transparent text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-white/5 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-colors shadow-sm"
                  >
                    <IconPhoto size={14} /> Pick From Library
                  </button>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                    Or Enter Image URL
                  </label>
                  <input
                    type="text"
                    value={profile.logo_url}
                    onChange={(e) => handleChange("logo_url", e.target.value)}
                    placeholder="/afas-logo.png or https://..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#131326] border border-gray-200 dark:border-transparent text-xs font-medium text-gray-900 dark:text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            {/* Acronym & Auto-Fill Helper */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                    Organization Acronym / Short Name
                  </label>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={profile.organization_acronym}
                    onChange={(e) => handleChange("organization_acronym", e.target.value)}
                    placeholder="e.g. AFAS"
                    className="flex-1 px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-200 dark:border-transparent text-sm font-bold text-gray-900 dark:text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={handleAutoFillFromAcronym}
                    title="Generate co-branding and badges automatically from acronym"
                    className="px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 hover:bg-blue-100 text-[10px] font-black uppercase tracking-wider flex items-center gap-1 shrink-0"
                  >
                    <IconSparkles size={14} /> Auto-fill
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5">
                  Co-Branding Title
                </label>
                <input
                  type="text"
                  value={profile.cobranding_title}
                  onChange={(e) => handleChange("cobranding_title", e.target.value)}
                  placeholder="e.g. SPE UI x AFAS"
                  className="w-full px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-200 dark:border-transparent text-sm font-bold text-gray-900 dark:text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5">
                Organization Full Name &amp; Subtitle
              </label>
              <input
                type="text"
                value={profile.organization_full_name}
                onChange={(e) => handleChange("organization_full_name", e.target.value)}
                placeholder="e.g. Association of Faculty of Arts Students, University of Ibadan"
                className="w-full px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-200 dark:border-transparent text-sm font-medium text-gray-900 dark:text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5">
                Faculty / Branch / Unit Subtitle (Used on Voter Verification)
              </label>
              <input
                type="text"
                value={profile.faculty_name}
                onChange={(e) => handleChange("faculty_name", e.target.value)}
                placeholder="e.g. Faculty of Arts"
                className="w-full px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-200 dark:border-transparent text-sm font-medium text-gray-900 dark:text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5">
                Electoral Commission Name
              </label>
              <input
                type="text"
                value={profile.electoral_commission_name ?? ""}
                onChange={(e) => handleChange("electoral_commission_name", e.target.value)}
                placeholder="e.g. NAHEC or AFAS Electoral Commission"
                className="w-full px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-200 dark:border-transparent text-sm font-bold text-gray-900 dark:text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              />
              <p className="text-[11px] text-gray-400 mt-1">
                Shown inside voting link emails, accreditation emails, and ballot confirmation receipt sign-offs.
              </p>
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5">
                Email Sender Display Name
              </label>
              <input
                type="text"
                value={profile.email_sender_name ?? "SEMS"}
                onChange={(e) => handleChange("email_sender_name", e.target.value)}
                placeholder="e.g. SEMS"
                className="w-full px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-200 dark:border-transparent text-sm font-bold text-gray-900 dark:text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              />
              <p className="text-[11px] text-gray-400 mt-1">
                Shown as the inbox From sender name (for example SEMS). Separate from the electoral commission name inside email content.
              </p>
            </div>
          </div>

          {/* Section 2: Copy & Headline */}
          <div className="bg-white dark:bg-[#131326] p-6 sm:p-8 rounded-2xl sm:rounded-[2.5rem] border border-gray-100 dark:border-transparent space-y-6">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-4">
              <div>
                <h3 className="text-lg font-black text-gray-900 dark:text-white">
                  Portal Messaging &amp; Badges
                </h3>
                <p className="text-xs text-gray-500 font-medium mt-0.5">
                  Control the hero headlines, descriptions, and badge indicators shown to voters.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5">
                Hero Headline
              </label>
              <textarea
                rows={2}
                value={profile.hero_title}
                onChange={(e) => handleChange("hero_title", e.target.value)}
                placeholder="Guest Voting,&#10;Secure &amp; Direct."
                className="w-full px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-200 dark:border-transparent text-sm font-bold text-gray-900 dark:text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 resize-none"
              />
              <p className="text-[11px] text-gray-400 mt-1">
                Tip: Press Enter for a line break across the main heading.
              </p>
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5">
                Hero Description
              </label>
              <textarea
                rows={3}
                value={profile.hero_description}
                onChange={(e) => handleChange("hero_description", e.target.value)}
                placeholder="Electoral portal provided in collaboration with..."
                className="w-full px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-200 dark:border-transparent text-sm font-medium text-gray-900 dark:text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 resize-none leading-relaxed"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5">
                  Portal Badge (Homepage)
                </label>
                <input
                  type="text"
                  value={profile.portal_badge}
                  onChange={(e) => handleChange("portal_badge", e.target.value)}
                  placeholder="e.g. Official AFAS Electoral Portal"
                  className="w-full px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-200 dark:border-transparent text-sm font-bold text-gray-900 dark:text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5">
                  Voter Verification Badge (Auth Screen)
                </label>
                <input
                  type="text"
                  value={profile.auth_badge}
                  onChange={(e) => handleChange("auth_badge", e.target.value)}
                  placeholder="e.g. AFAS Voter Verification"
                  className="w-full px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-200 dark:border-transparent text-sm font-bold text-gray-900 dark:text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>

          {/* Section 4: Portal Display Preferences */}
          <div className="bg-white dark:bg-[#131326] p-6 sm:p-8 rounded-2xl sm:rounded-[2.5rem] border border-gray-100 dark:border-transparent space-y-6">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-4">
              <div>
                <h3 className="text-lg font-black text-gray-900 dark:text-white">
                  Portal Display Preferences
                </h3>
                <p className="text-xs text-gray-500 font-medium mt-0.5">
                  Control which election sections are visible on the public frontend portal.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-100 dark:border-transparent">
              <div className="space-y-0.5">
                <span className="text-sm font-black text-gray-900 dark:text-white block">
                  Hide Completed Elections
                </span>
                <span className="text-xs text-gray-500 dark:text-gray-400 font-medium block">
                  When enabled, completed elections will not appear on the guest portal frontend.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setProfile((prev) => ({
                    ...prev,
                    hide_completed_elections: !prev.hide_completed_elections,
                  }));
                  setSaveSuccess(false);
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  profile.hide_completed_elections ? "bg-blue-600" : "bg-gray-200 dark:bg-gray-700"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                    profile.hide_completed_elections ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Section 4: Official Results PDF Branding */}
          <div className="bg-white dark:bg-[#131326] p-6 sm:p-8 rounded-2xl sm:rounded-[2.5rem] border border-gray-100 dark:border-transparent space-y-6">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-pink-50 dark:bg-pink-950/40 text-pink-600 dark:text-pink-400">
                    <IconFileTypePdf size={18} />
                  </div>
                  <h3 className="text-lg font-black text-gray-900 dark:text-white">
                    Official Results PDF Branding
                  </h3>
                </div>
                <p className="text-xs text-gray-500 font-medium mt-1">
                  Customize the organization headers, commission titles, and primary color scheme used on official election result PDF exports.
                </p>
              </div>
            </div>

            {/* PDF Header Organization Line */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                  Header Organization Title (Top Line)
                </label>
                <button
                  type="button"
                  onClick={handleAutoFillPdfFromOrg}
                  className="text-[10px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                >
                  <IconSparkles size={12} /> Copy from Organization
                </button>
              </div>
              <input
                type="text"
                value={profile.pdf_header_title || ""}
                onChange={(e) => handleChange("pdf_header_title", e.target.value)}
                placeholder={profile.organization_full_name || profile.organization_name || "e.g. ASSOCIATION OF FACULTY OF ARTS STUDENTS"}
                className="w-full px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-200 dark:border-transparent text-sm font-bold text-gray-900 dark:text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              />
              <p className="text-[11px] text-gray-400 mt-1">
                If left blank, automatically defaults to your Organization Full Name in uppercase.
              </p>
            </div>

            {/* Sub-headers grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5">
                  Electoral Commission Subtitle
                </label>
                <input
                  type="text"
                  value={profile.pdf_commission_title || ""}
                  onChange={(e) => handleChange("pdf_commission_title", e.target.value)}
                  placeholder="INDEPENDENT ELECTORAL COMMISSION"
                  className="w-full px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-200 dark:border-transparent text-sm font-bold text-gray-900 dark:text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5">
                  Institution / University Line
                </label>
                <input
                  type="text"
                  value={profile.pdf_institution_title || ""}
                  onChange={(e) => handleChange("pdf_institution_title", e.target.value)}
                  placeholder="UNIVERSITY OF IBADAN"
                  className="w-full px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-200 dark:border-transparent text-sm font-bold text-gray-900 dark:text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Primary Accent Color & Swatches */}
            <div className="space-y-3">
              <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400">
                Primary PDF Accent Color (Tables &amp; Highlights)
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 p-2 rounded-xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-200 dark:border-transparent">
                  <input
                    type="color"
                    value={profile.pdf_primary_color || "#B40F69"}
                    onChange={(e) => handleChange("pdf_primary_color", e.target.value)}
                    className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent p-0"
                  />
                  <input
                    type="text"
                    value={profile.pdf_primary_color || "#B40F69"}
                    onChange={(e) => handleChange("pdf_primary_color", e.target.value)}
                    placeholder="#B40F69"
                    className="w-24 px-2 py-1 rounded-lg bg-white dark:bg-[#131326] text-xs font-mono font-bold text-gray-900 dark:text-white uppercase outline-none border border-gray-200 dark:border-gray-800"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {PDF_COLOR_SWATCHES.map((swatch) => (
                    <button
                      key={swatch.hex}
                      type="button"
                      onClick={() => handleChange("pdf_primary_color", swatch.hex)}
                      title={swatch.name}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all ${
                        (profile.pdf_primary_color || "#B40F69").toUpperCase() === swatch.hex.toUpperCase()
                          ? "border-blue-600 bg-blue-50 text-blue-900 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-500"
                          : "border-gray-200 dark:border-gray-800 bg-white dark:bg-[#1a1a32] text-gray-600 dark:text-gray-300 hover:border-gray-300"
                      }`}
                    >
                      <span className="w-3 h-3 rounded-full shrink-0 shadow-sm" style={{ backgroundColor: swatch.hex }} />
                      <span>{swatch.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Custom Watermark / Logo Override */}
            <div className="space-y-2 pt-2 border-t border-gray-100 dark:border-gray-800">
              <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400">
                PDF Watermark &amp; Header Logo Override (Optional)
              </label>

              <div className="flex flex-col sm:flex-row items-center gap-4">
                <input
                  type="text"
                  value={profile.pdf_watermark_url || ""}
                  onChange={(e) => handleChange("pdf_watermark_url", e.target.value)}
                  placeholder={profile.logo_url ? `Default: using main logo (${profile.logo_url})` : "Enter image URL or pick from library"}
                  className="flex-1 w-full px-3.5 py-2.5 rounded-xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-200 dark:border-transparent text-xs font-medium text-gray-900 dark:text-white outline-none focus:border-blue-500"
                />

                <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                  <label className="flex items-center gap-1.5 bg-gray-100 dark:bg-[#1a1a32] hover:bg-gray-200 dark:hover:bg-white/10 text-gray-700 dark:text-gray-200 px-3.5 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors">
                    <IconUpload size={14} />
                    {uploadingWatermark ? "Uploading..." : "Upload"}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleWatermarkUpload}
                      disabled={uploadingWatermark}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowWatermarkMediaPicker(true)}
                    className="flex items-center gap-1.5 bg-gray-100 dark:bg-[#1a1a32] hover:bg-gray-200 dark:hover:bg-white/10 text-gray-700 dark:text-gray-200 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors"
                  >
                    <IconPhoto size={14} /> Library
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-gray-400">
                Leave empty to automatically use your organization partner logo on the PDF header and watermark background.
              </p>
            </div>
          </div>

          {/* Section 5: Portal Display Preferences */}
          <div className="bg-white dark:bg-[#131326] p-6 sm:p-8 rounded-2xl sm:rounded-[2.5rem] border border-gray-100 dark:border-transparent space-y-6">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-4">
              <div>
                <h3 className="text-lg font-black text-gray-900 dark:text-white">
                  Portal Display Preferences
                </h3>
                <p className="text-xs text-gray-500 font-medium mt-0.5">
                  Control which election sections are visible on the public frontend portal.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-gray-50 dark:bg-[#1a1a32] border border-gray-100 dark:border-transparent">
              <div className="space-y-0.5">
                <span className="text-sm font-black text-gray-900 dark:text-white block">
                  Hide Completed Elections
                </span>
                <span className="text-xs text-gray-500 dark:text-gray-400 font-medium block">
                  When enabled, completed elections will not appear on the guest portal frontend.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setProfile((prev) => ({
                    ...prev,
                    hide_completed_elections: !prev.hide_completed_elections,
                  }));
                  setSaveSuccess(false);
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  profile.hide_completed_elections ? "bg-blue-600" : "bg-gray-200 dark:bg-gray-700"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                    profile.hide_completed_elections ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Live Interactive Preview */}
        <div className="lg:col-span-5 sticky top-6 space-y-4">
          <div className="flex items-center justify-between px-2">
            <span className="text-xs font-black uppercase tracking-widest text-gray-400">
              Live Preview
            </span>
            {/* Tab switch */}
            <div className="flex items-center gap-1 p-1 bg-gray-100 dark:bg-[#1a1a32] rounded-xl">
              <button
                type="button"
                onClick={() => setPreviewTab("portal")}
                className={`px-3 py-1 rounded-lg text-xs font-black uppercase tracking-wider transition-all ${
                  previewTab === "portal"
                    ? "bg-white dark:bg-[#0f0f1c] text-blue-600 dark:text-blue-400 shadow-sm"
                    : "text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
                }`}
              >
                Portal Frontend
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab("pdf")}
                className={`px-3 py-1 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5 ${
                  previewTab === "pdf"
                    ? "bg-white dark:bg-[#0f0f1c] text-pink-600 dark:text-pink-400 shadow-sm"
                    : "text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
                }`}
              >
                <IconFileTypePdf size={13} /> Results PDF
              </button>
            </div>
          </div>

          {previewTab === "portal" ? (
            <>
              {/* Preview Card 1: Homepage Header */}
              <div className="bg-white dark:bg-[#131326] rounded-3xl p-6 sm:p-8 border border-gray-100 dark:border-transparent text-gray-900 dark:text-white shadow-xl space-y-6 transition-colors">
                <div className="flex items-center gap-1.5 text-[10px] font-black text-gray-400 dark:text-gray-400 uppercase tracking-widest pb-3 border-b border-gray-100 dark:border-gray-800">
                  <IconInfoCircle size={14} /> Guest Portal Header Mockup
                </div>

                {/* Lockup */}
                <div className="flex items-center gap-3 flex-wrap">
                  {profile.logo_url ? (
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center p-0.5 shrink-0 overflow-hidden">
                      <img
                        src={profile.logo_url}
                        alt={profile.organization_acronym}
                        className="w-full h-full object-contain"
                      />
                    </div>
                  ) : null}
                  <div className="flex flex-col justify-center min-w-0">
                    <span className="text-xs font-black tracking-widest uppercase text-gray-900 dark:text-white truncate">
                      {profile.cobranding_title || "SPE UI x PARTNER"}
                    </span>
                    <span className="text-[10px] text-gray-500 dark:text-gray-400 font-medium">
                      {profile.organization_full_name || "Partner Organization"}
                    </span>
                  </div>
                </div>

                {/* Hero Heading */}
                <h1 className="text-2xl sm:text-3xl font-black leading-tight text-gray-900 dark:text-white tracking-tight whitespace-pre-line">
                  {profile.hero_title || "Guest Voting,\nSecure & Direct."}
                </h1>

                {/* Hero Description */}
                <p className="text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-300 leading-relaxed">
                  {profile.hero_description || "Electoral portal provided in collaboration with..."}
                </p>

                {/* Badge & Portal Settings Status */}
                <div className="space-y-3">
                  <div>
                    <span className="inline-flex items-center rounded-full bg-gray-100 dark:bg-white/10 px-3.5 py-1.5 text-[11px] font-bold text-gray-700 dark:text-gray-200 border border-gray-200/50 dark:border-transparent">
                      {profile.portal_badge || "Official Electoral Portal"}
                    </span>
                  </div>

                  <div className="pt-3 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between text-xs">
                    <span className="font-bold text-gray-400">Completed Elections Section</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${profile.hide_completed_elections ? "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"}`}>
                      {profile.hide_completed_elections ? "Hidden from Frontend" : "Visible on Frontend"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Preview Card 2: Auth Verification Header */}
              <div className="rounded-3xl border border-gray-100 dark:border-transparent bg-white dark:bg-[#131326] p-5 shadow-sm space-y-3 transition-colors">
                <div className="text-[10px] font-black text-gray-400 dark:text-gray-400 uppercase tracking-widest pb-2 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
                  <span>Voter Auth Screen Stripe</span>
                  <span className="text-blue-600 dark:text-blue-400 font-bold">Step 1</span>
                </div>

                <div 
                  className="rounded-2xl p-5 text-white transition-all shadow-md"
                  style={{
                    background: profile.pdf_primary_color
                      ? `linear-gradient(135deg, ${profile.pdf_primary_color}, #0F172A)`
                      : "linear-gradient(135deg, #2563EB, #1D4ED8)"
                  }}
                >
                  <div className="flex items-center gap-2 mb-2">
                    <div className="h-6 w-6 rounded-md bg-white/20 flex items-center justify-center text-xs font-black">
                      <IconCheck size={14} className="text-white" />
                    </div>
                    <span className="text-[10px] font-bold tracking-[0.15em] uppercase text-white/90">
                      {profile.auth_badge || "Voter Verification"}
                    </span>
                  </div>
                  <p className="text-sm font-bold">Executive Council Elections</p>
                  <p className="text-[11px] text-white/80 mt-0.5">Verify your matric number to access the voting booth.</p>
                </div>
              </div>
            </>
          ) : (
            /* Results PDF Mockup */
            <div className="bg-white rounded-3xl p-5 sm:p-7 shadow-2xl border border-gray-200 space-y-4 text-slate-800 relative overflow-hidden">
              {/* Watermark preview in background */}
              {(profile.pdf_watermark_url || profile.logo_url) && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.09] select-none p-8">
                  <img
                    src={profile.pdf_watermark_url || profile.logo_url}
                    alt="Watermark"
                    className="max-w-[70%] max-h-[70%] object-contain"
                  />
                </div>
              )}

              {/* PDF Document Header bar & Page Switcher */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-red-400" />
                  <div className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                  <span className="text-[10px] font-mono font-bold text-slate-400 ml-1">
                    A4 PDF Live Preview
                  </span>
                </div>

                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setPdfPreviewPage(1)}
                    className={`px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                      pdfPreviewPage === 1
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    Page 1: Cover
                  </button>
                  <button
                    type="button"
                    onClick={() => setPdfPreviewPage(2)}
                    className={`px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                      pdfPreviewPage === 2
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    Page 2: Results
                  </button>
                </div>
              </div>

              {pdfPreviewPage === 1 ? (
                /* ─── PAGE 1: OFFICIAL COVER PAGE PREVIEW ─── */
                <div className="py-6 px-3 flex flex-col items-center text-center space-y-6 relative min-h-[460px] justify-between">
                  {/* Top Seal Tag */}
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-600 uppercase tracking-widest">
                    <span>Official Electoral Document</span>
                  </div>

                  {/* Centered Large Logo */}
                  <div className="space-y-4 flex flex-col items-center">
                    <div className="w-24 h-24 rounded-2xl bg-white border border-slate-200/80 p-2 flex items-center justify-center shrink-0 shadow-sm overflow-hidden">
                      {profile.logo_url || profile.pdf_watermark_url ? (
                        <img
                          src={profile.logo_url || profile.pdf_watermark_url}
                          alt="Organization Logo"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <IconPhoto size={36} className="text-slate-300" />
                      )}
                    </div>

                    {/* Organization & Commission Titles */}
                    <div className="space-y-1 max-w-sm">
                      <h3
                        className="text-base sm:text-lg font-black tracking-tight uppercase leading-snug"
                        style={{ color: profile.pdf_primary_color || "#B40F69" }}
                      >
                        {profile.pdf_header_title || profile.organization_full_name || profile.organization_name || "GUEST ORGANIZATION"}
                      </h3>
                      <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        {profile.pdf_commission_title || "INDEPENDENT ELECTORAL COMMISSION"}
                      </p>
                      <p className="text-[9px] font-semibold text-slate-400 uppercase tracking-widest">
                        {profile.pdf_institution_title || "UNIVERSITY OF IBADAN"}
                      </p>
                    </div>

                    {/* Decorative Divider */}
                    <div
                      className="w-16 h-1 rounded-full my-2"
                      style={{ backgroundColor: profile.pdf_primary_color || "#B40F69" }}
                    />

                    {/* Large Document Title */}
                    <div className="space-y-1 pt-1">
                      <h2
                        className="text-2xl sm:text-3xl font-black tracking-tight uppercase"
                        style={{ color: profile.pdf_primary_color || "#B40F69" }}
                      >
                        OFFICIAL ELECTION RESULT
                      </h2>
                      <p className="text-sm font-bold text-slate-700">
                        Executive Council Elections
                      </p>
                    </div>
                  </div>

                  {/* Certified Footnote */}
                  <div className="w-full pt-4 border-t border-slate-100 flex items-center justify-between text-[9px] font-semibold text-slate-400">
                    <span>Certified &amp; Irreversible</span>
                    <span className="font-bold">Page 1 of 5 (Cover)</span>
                  </div>
                </div>
              ) : (
                /* ─── PAGE 2: RESULTS BREAKDOWN & TABLES ─── */
                <div className="space-y-4">
                  {/* Running PDF Header */}
                  <div className="flex items-start justify-between gap-3 pt-1">
                    {(profile.logo_url || profile.pdf_watermark_url) ? (
                      <div className="w-12 h-12 rounded-lg p-0.5 bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden">
                        <img
                          src={profile.logo_url || profile.pdf_watermark_url}
                          alt="Logo"
                          className="w-full h-full object-contain"
                        />
                      </div>
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-slate-100 flex items-center justify-center text-[10px] font-bold text-slate-400 shrink-0">
                        Logo
                      </div>
                    )}

                    <div className="text-right">
                      <p
                        className="text-xs font-black uppercase leading-tight"
                        style={{ color: profile.pdf_primary_color || "#B40F69" }}
                      >
                        {profile.pdf_header_title || profile.organization_full_name || profile.organization_name || "GUEST ORGANIZATION"}
                      </p>
                      <p className="text-[9px] font-bold text-slate-600 uppercase mt-0.5">
                        {profile.pdf_commission_title || "INDEPENDENT ELECTORAL COMMISSION"}
                      </p>
                      <p className="text-[8px] font-semibold text-slate-400 uppercase">
                        {profile.pdf_institution_title || "UNIVERSITY OF IBADAN"}
                      </p>
                    </div>
                  </div>

                  {/* PDF Document Title Banner */}
                  <div className="text-center pt-2 pb-1">
                    <p
                      className="text-base font-black tracking-tight uppercase"
                      style={{ color: profile.pdf_primary_color || "#B40F69" }}
                    >
                      PRESIDENT ELECTION RESULT
                    </p>
                    <p className="text-[10px] font-bold text-slate-500 mt-0.5">
                      Total Votes Counted: 774
                    </p>
                  </div>

                  {/* Simulated AutoTable */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden shadow-sm text-xs">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr
                          className="text-white text-[9px] font-black uppercase tracking-wider"
                          style={{ backgroundColor: profile.pdf_primary_color || "#B40F69" }}
                        >
                          <th className="py-2 px-2 text-center w-10">S/N</th>
                          <th className="py-2 px-3 text-left">CANDIDATE NAME</th>
                          <th className="py-2 px-2 text-center w-16">VOTES</th>
                          <th className="py-2 px-2 text-center w-14">%</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-[10px] font-medium text-slate-700 bg-white">
                        <tr>
                          <td className="py-2 px-2 text-center font-bold text-slate-400">1</td>
                          <td className="py-2 px-3 font-bold text-slate-900">Adebayo Oluwaseun E.</td>
                          <td className="py-2 px-2 text-center font-bold">452</td>
                          <td className="py-2 px-2 text-center font-bold text-emerald-600">58.4%</td>
                        </tr>
                        <tr className="bg-slate-50/50">
                          <td className="py-2 px-2 text-center font-bold text-slate-400">2</td>
                          <td className="py-2 px-3 font-bold text-slate-900">Ogunleye Toluwani P.</td>
                          <td className="py-2 px-2 text-center font-bold">322</td>
                          <td className="py-2 px-2 text-center font-bold text-slate-600">41.6%</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* PDF Document Footer */}
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[9px] font-medium text-slate-400">
                    <span>Certified by Electoral Commission</span>
                    <span className="font-bold">Page 2 of 5 (Results)</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Media Picker Modal for Main Logo */}
      <MediaPickerModal
        isOpen={showMediaPicker}
        apiEndpoint="/api/guest/media"
        onSelect={(file) => {
          handleChange("logo_url", file.url);
          setShowMediaPicker(false);
        }}
        onClose={() => setShowMediaPicker(false)}
      />

      {/* Media Picker Modal for Watermark */}
      <MediaPickerModal
        isOpen={showWatermarkMediaPicker}
        apiEndpoint="/api/guest/media"
        onSelect={(file) => {
          handleChange("pdf_watermark_url", file.url);
          setShowWatermarkMediaPicker(false);
        }}
        onClose={() => setShowWatermarkMediaPicker(false)}
      />
    </div>
  );
}

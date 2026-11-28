"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  IconSend,
  IconEye,
  IconCode,
  IconBold,
  IconItalic,
  IconUnderline,
  IconStrikethrough,
  IconAlignLeft,
  IconAlignCenter,
  IconAlignRight,
  IconList,
  IconListNumbers,
  IconLink,
  IconPhoto,
  IconMinus,
  IconLetterT,
  IconH1,
  IconH2,
  IconH3,
  IconArrowBackUp,
  IconArrowForwardUp,
  IconUsers,
  IconSearch,
  IconX,
  IconCheckbox,
  IconSquare,
  IconLoader2,
  IconCircleCheck,
  IconAlertCircle,
  IconPalette,
} from "@tabler/icons-react";
import MediaPickerModal from "@/components/cms/MediaPickerModal";

/* ═══════════════════════════════════════════════════════
   TYPES
   ═══════════════════════════════════════════════════════ */
export interface Recipient {
  id: string;
  email: string;
  label?: string;       // e.g. voter name, displayed in the list
  sublabel?: string;    // e.g. "Subscribed Jan 1, 2026" or "300 Level"
  badge?: string;       // e.g. "New" / "Read" / level
  badgeColor?: "green" | "amber" | "blue" | "gray";
  accreditation_url?: string;
}

type EditorMode = "visual" | "html" | "preview";
type CampaignStep = "compose" | "recipients" | "review";

export interface EmailCampaignEditorProps {
  /** Page title */
  title: string;
  /** Subtitle below the title */
  subtitle: string;
  /** Source label for queue (e.g. "newsletter" | "voters") */
  source: string;
  /** Recipients to choose from */
  recipients: Recipient[];
  /** Whether recipients are still loading */
  loadingRecipients: boolean;
  /** Total count text, e.g. "120 newsletter subscribers" */
  recipientCountLabel: string;
  /** Whether to include unsubscribe link in email footer */
  includeUnsubscribe?: boolean;
  /** Custom send endpoint (default: /api/email-queue/send) */
  sendEndpoint?: string;
  /** Custom media endpoint (default: /api/media) */
  mediaEndpoint?: string;
  /** Optional override for sender display name in header & preview */
  senderName?: string;
  /** Optional override for footer attribution text */
  footerText?: string;
  /** Callback after successful send - parent can refresh/reset */
  onSendComplete?: () => void;
}

/* ═══════════════════════════════════════════════════════
   MAIN COMPONENT
   ═══════════════════════════════════════════════════════ */
export default function EmailCampaignEditor({
  title,
  subtitle,
  source,
  recipients,
  loadingRecipients,
  recipientCountLabel,
  includeUnsubscribe = true,
  sendEndpoint = "/api/email-queue/send",
  mediaEndpoint = "/api/media",
  senderName: senderNameProp,
  footerText: footerTextProp,
  onSendComplete,
}: EmailCampaignEditorProps) {
  const isGuestCampaign = sendEndpoint.startsWith("/api/guest/");
  const [resolvedSenderName, setResolvedSenderName] = useState(
    senderNameProp || (isGuestCampaign ? "SEMS" : "SPE-UI")
  );
  const [resolvedFooterText, setResolvedFooterText] = useState(
    footerTextProp ||
      (isGuestCampaign
        ? "SEMS"
        : "Society of Petroleum Engineers, University of Ibadan Student Chapter")
  );

  useEffect(() => {
    if (!isGuestCampaign || (senderNameProp && footerTextProp)) return;
    let cancelled = false;
    fetch("/api/guest/profile")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const sender =
          senderNameProp ||
          (typeof data.email_sender_name === "string" && data.email_sender_name.trim()) ||
          "SEMS";
        const rawOrgFull =
          typeof data.organization_full_name === "string" ? data.organization_full_name.trim() : "";
        const isGenericDefault =
          !rawOrgFull || rawOrgFull.toLowerCase().startsWith("guest electoral session");
        const footer = footerTextProp || (isGenericDefault ? sender : rawOrgFull);
        setResolvedSenderName(sender);
        setResolvedFooterText(footer);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isGuestCampaign, senderNameProp, footerTextProp]);
  // Steps
  const [step, setStep] = useState<CampaignStep>("compose");

  // Email content
  const [subject, setSubject] = useState("");
  const [htmlContent, setHtmlContent] = useState("");
  const [editorMode, setEditorMode] = useState<EditorMode>("visual");

  // Recipients
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [recipientSearch, setRecipientSearch] = useState("");

  // Sending
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<{ queued: number; total: number; batchId: string } | null>(null);
  const [sendError, setSendError] = useState("");
  const [deliveryProgress, setDeliveryProgress] = useState<{ sent: number; total: number } | null>(null);

  // Editor ref
  const editorRef = useRef<HTMLDivElement>(null);

  // Sync editor content
  const syncFromEditor = useCallback(() => {
    if (editorRef.current) {
      setHtmlContent(editorRef.current.innerHTML);
    }
  }, []);

  const startDeliveryPump = async (processUrl: string, total: number) => {
    let currentSent = 0;
    setDeliveryProgress({ sent: 0, total });
    try {
      let done = false;
      while (!done) {
        const res = await fetch(`${processUrl}?limit=30`, { method: "POST" });
        if (!res.ok) break;
        const pData = await res.json();
        const batchSent = (pData.sent || 0) + (pData.failed || 0);
        currentSent += batchSent;
        setDeliveryProgress({ sent: currentSent, total });
        if (batchSent === 0 || (pData.remaining ?? 0) <= 0) {
          done = true;
        }
      }
    } catch {
      // Background pump completed or stopped; status available in Analytics
    }
  };

  // Send campaign - queues emails then kicks off delivery pump
  const handleSend = async () => {
    if (!subject.trim() || !htmlContent.trim() || selectedIds.size === 0) return;
    setSending(true);
    setSendError("");
    setSendResult(null);

    const wrappedHtml = wrapInEmailTemplate(
      htmlContent,
      subject,
      includeUnsubscribe,
      resolvedSenderName,
      resolvedFooterText
    );

    const selectedRecipients = recipients
      .filter((r) => selectedIds.has(r.id))
      .map((r) => ({
        id: r.id,
        email: r.email,
        label: r.label,
        ...(r.accreditation_url ? { accreditation_url: r.accreditation_url } : {}),
      }));

    try {
      const res = await fetch(sendEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: subject.trim(),
          html: wrappedHtml,
          recipients: selectedRecipients,
          source,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSendError(data.error || "Failed to queue emails");
      } else {
        setSendResult(data);
        onSendComplete?.();
        const processEndpoint = sendEndpoint.replace("/send", "/process");
        startDeliveryPump(processEndpoint, data.total || selectedRecipients.length);
      }
    } catch {
      setSendError("Network error. Please try again.");
    }
    setSending(false);
  };


  // Filtered recipients
  const filteredRecipients = recipients.filter((r) =>
    r.email.toLowerCase().includes(recipientSearch.toLowerCase()) ||
    (r.label?.toLowerCase().includes(recipientSearch.toLowerCase()))
  );

  const allFilteredSelected =
    filteredRecipients.length > 0 &&
    filteredRecipients.every((r) => selectedIds.has(r.id));

  const toggleRecipient = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (allFilteredSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        filteredRecipients.forEach((r) => next.delete(r.id));
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        filteredRecipients.forEach((r) => next.add(r.id));
        return next;
      });
    }
  };

  const canProceedToRecipients = subject.trim() && htmlContent.trim();
  const canProceedToReview = selectedIds.size > 0;

  return (
    <div className="p-4 sm:p-6 lg:p-12">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-6xl mx-auto"
      >
        {/* Header */}
        <header className="mb-6 sm:mb-10">
          <div className="space-y-1 sm:space-y-2">
            <h2 className="text-2xl sm:text-4xl font-black text-gray-900 dark:text-white tracking-tight">{title}</h2>
            <p className="text-xs sm:text-sm text-gray-500 font-medium">{subtitle}</p>
          </div>
        </header>

        {/* Step Indicator */}
        <div className="flex items-center gap-2 mb-6 sm:mb-8 overflow-x-auto pb-1 sm:pb-0">
          {(["compose", "recipients", "review"] as CampaignStep[]).map((s, i) => {
            const labels = ["Compose", "Recipients", "Review & Send"];
            const icons = [IconLetterT, IconUsers, IconSend];
            const Icon = icons[i];
            const isActive = step === s;
            const stepIdx = ["compose", "recipients", "review"].indexOf(step);
            const isPast = i < stepIdx;

            return (
              <button
                key={s}
                onClick={() => {
                  if (isPast) setStep(s);
                  if (s === "recipients" && canProceedToRecipients) setStep(s);
                  if (s === "review" && canProceedToRecipients && canProceedToReview) setStep(s);
                }}
                className={`flex items-center gap-2 px-3.5 sm:px-5 py-2.5 sm:py-3 rounded-2xl text-xs font-black uppercase tracking-widest transition-all shrink-0 cursor-pointer ${
                  isActive
                    ? "bg-blue-600 text-white shadow-lg shadow-blue-200"
                    : isPast
                    ? "bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 hover:bg-blue-100"
                    : "bg-gray-50 dark:bg-[#1a1a32] text-gray-300"
                }`}
              >
                <Icon size={14} />
                {labels[i]}
              </button>
            );
          })}
        </div>

        {/* Step Content */}
        <AnimatePresence mode="wait">
          {step === "compose" && (
            <motion.div
              key="compose"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
            >
              <ComposeStep
                subject={subject}
                setSubject={setSubject}
                htmlContent={htmlContent}
                setHtmlContent={setHtmlContent}
                editorMode={editorMode}
                setEditorMode={setEditorMode}
                editorRef={editorRef}
                syncFromEditor={syncFromEditor}
                mediaEndpoint={mediaEndpoint}
                senderName={resolvedSenderName}
              />
              <div className="flex justify-end mt-6">
                <button
                  onClick={() => { syncFromEditor(); setStep("recipients"); }}
                  disabled={!canProceedToRecipients}
                  className="flex items-center gap-2 bg-blue-600 text-white px-6 sm:px-8 py-3.5 sm:py-4 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-blue-200 hover:bg-blue-700 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  Next: Pick Recipients
                  <IconUsers size={16} />
                </button>
              </div>
            </motion.div>
          )}

          {step === "recipients" && (
            <motion.div
              key="recipients"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
            >
              <RecipientStep
                recipients={filteredRecipients}
                totalCount={recipients.length}
                countLabel={recipientCountLabel}
                loading={loadingRecipients}
                selectedIds={selectedIds}
                recipientSearch={recipientSearch}
                setRecipientSearch={setRecipientSearch}
                toggleRecipient={toggleRecipient}
                toggleAll={toggleAll}
                allFilteredSelected={allFilteredSelected}
              />
              <div className="flex justify-between mt-6">
                <button
                  onClick={() => setStep("compose")}
                  className="flex items-center gap-2 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 px-5 sm:px-6 py-3.5 sm:py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-gray-200 transition-all cursor-pointer"
                >
                  Back
                </button>
                <button
                  onClick={() => setStep("review")}
                  disabled={!canProceedToReview}
                  className="flex items-center gap-2 bg-blue-600 text-white px-6 sm:px-8 py-3.5 sm:py-4 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-blue-200 hover:bg-blue-700 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  Next: Review
                  <IconSend size={16} />
                </button>
              </div>
            </motion.div>
          )}

          {step === "review" && (
            <motion.div
              key="review"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
            >
              <ReviewStep
                subject={subject}
                htmlContent={htmlContent}
                selectedCount={selectedIds.size}
                sending={sending}
                sendResult={sendResult}
                sendError={sendError}
                onSend={handleSend}
                deliveryProgress={deliveryProgress}
                senderName={resolvedSenderName}
              />
              <div className="flex justify-between mt-6">
                {!sendResult && (
                  <button
                    onClick={() => setStep("recipients")}
                    disabled={sending}
                    className="flex items-center gap-2 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 px-5 sm:px-6 py-3.5 sm:py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-gray-200 transition-all disabled:opacity-50 cursor-pointer"
                  >
                    Back
                  </button>
                )}
                {sendResult && (
                  <button
                    onClick={() => {
                      setSubject("");
                      setHtmlContent("");
                      setSelectedIds(new Set());
                      setSendResult(null);
                      setSendError("");
                      setStep("compose");
                      if (editorRef.current) editorRef.current.innerHTML = "";
                    }}
                    className="flex items-center gap-2 bg-blue-600 text-white px-6 sm:px-8 py-3.5 sm:py-4 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-blue-200 hover:bg-blue-700 transition-all cursor-pointer"
                  >
                    New Campaign
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   STEP 1: COMPOSE
   ═══════════════════════════════════════════════════════ */
function ComposeStep({
  subject,
  setSubject,
  htmlContent,
  setHtmlContent,
  editorMode,
  setEditorMode,
  editorRef,
  syncFromEditor,
  mediaEndpoint = "/api/media",
  senderName = "SPE-UI",
}: {
  subject: string;
  setSubject: (v: string) => void;
  htmlContent: string;
  setHtmlContent: (v: string) => void;
  editorMode: EditorMode;
  setEditorMode: (v: EditorMode) => void;
  editorRef: React.RefObject<HTMLDivElement | null>;
  syncFromEditor: () => void;
  mediaEndpoint?: string;
  senderName?: string;
}) {
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkText, setLinkText] = useState("");
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const savedSelectionRef = useRef<Range | null>(null);

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      savedSelectionRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    const sel = window.getSelection();
    if (sel && savedSelectionRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedSelectionRef.current);
    }
  };

  const exec = (cmd: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, value);
    syncFromEditor();
  };

  const insertLink = () => {
    if (!linkUrl.trim()) return;
    restoreSelection();
    editorRef.current?.focus();
    if (linkText.trim()) {
      const html = `<a href="${linkUrl}" style="color:#2563EB;text-decoration:underline;">${linkText}</a>`;
      document.execCommand("insertHTML", false, html);
    } else {
      document.execCommand("createLink", false, linkUrl);
    }
    syncFromEditor();
    setShowLinkModal(false);
    setLinkUrl("");
    setLinkText("");
  };

  const handleMediaSelect = (file: { url: string; name: string }) => {
    restoreSelection();
    editorRef.current?.focus();
    const html = `<img src="${file.url}" alt="${file.name}" style="max-width:100%;height:auto;border-radius:8px;margin:8px 0;" />`;
    document.execCommand("insertHTML", false, html);
    syncFromEditor();
    setShowMediaPicker(false);
  };

  const handleModeSwitch = (mode: EditorMode) => {
    if (editorMode === "visual") syncFromEditor();
    if (mode === "visual" && editorRef.current && editorMode === "html") {
      editorRef.current.innerHTML = htmlContent;
    }
    setEditorMode(mode);
  };

  const COLORS = [
    "#111827", "#374151", "#6B7280", "#EF4444", "#F97316", "#EAB308",
    "#22C55E", "#14B8A6", "#3B82F6", "#6366F1", "#A855F7", "#EC4899",
  ];

  return (
    <div className="space-y-6">
      {/* Subject */}
      <div className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm p-4 sm:p-8">
        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-3">
          Email Subject
        </label>
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder={`e.g. ${senderName} Election Update`}
          className="w-full bg-gray-50 dark:bg-[#1a1a32] border-none rounded-xl px-4 sm:px-5 py-3.5 sm:py-4 font-bold text-gray-900 dark:text-white text-base sm:text-lg outline-none focus:ring-2 focus:ring-blue-500/10 placeholder-gray-300"
        />
      </div>

      {/* Editor */}
      <div className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm overflow-hidden">
        {/* Mode Tabs */}
        <div className="flex items-center justify-between border-b border-gray-100 dark:border-transparent px-4 sm:px-6 py-3 overflow-x-auto">
          <div className="flex items-center gap-1">
            {([
              { key: "visual", label: "Editor", icon: IconLetterT },
              { key: "html", label: "HTML", icon: IconCode },
              { key: "preview", label: "Preview", icon: IconEye },
            ] as { key: EditorMode; label: string; icon: typeof IconLetterT }[]).map((tab) => (
              <button
                key={tab.key}
                onClick={() => handleModeSwitch(tab.key)}
                className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all shrink-0 cursor-pointer ${
                  editorMode === tab.key
                    ? "bg-blue-600 text-white"
                    : "text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5 dark:bg-[#1a1a32] hover:text-gray-600 dark:text-gray-400"
                }`}
              >
                <tab.icon size={13} />
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Toolbar (visual mode only) */}
        {editorMode === "visual" && (
          <div className="border-b border-gray-100 dark:border-transparent px-3 sm:px-4 py-2 flex flex-wrap items-center gap-1">
            <ToolbarGroup>
              <ToolbarBtn icon={IconArrowBackUp} title="Undo" onClick={() => exec("undo")} />
              <ToolbarBtn icon={IconArrowForwardUp} title="Redo" onClick={() => exec("redo")} />
            </ToolbarGroup>
            <ToolbarDivider />
            <ToolbarGroup>
              <ToolbarBtn icon={IconBold} title="Bold" onClick={() => exec("bold")} />
              <ToolbarBtn icon={IconItalic} title="Italic" onClick={() => exec("italic")} />
              <ToolbarBtn icon={IconUnderline} title="Underline" onClick={() => exec("underline")} />
              <ToolbarBtn icon={IconStrikethrough} title="Strikethrough" onClick={() => exec("strikeThrough")} />
            </ToolbarGroup>
            <ToolbarDivider />
            <ToolbarGroup>
              <ToolbarBtn icon={IconH1} title="Heading 1" onClick={() => exec("formatBlock", "h1")} />
              <ToolbarBtn icon={IconH2} title="Heading 2" onClick={() => exec("formatBlock", "h2")} />
              <ToolbarBtn icon={IconH3} title="Heading 3" onClick={() => exec("formatBlock", "h3")} />
              <ToolbarBtn icon={IconLetterT} title="Paragraph" onClick={() => exec("formatBlock", "p")} />
            </ToolbarGroup>
            <ToolbarDivider />
            <ToolbarGroup>
              <ToolbarBtn icon={IconAlignLeft} title="Align Left" onClick={() => exec("justifyLeft")} />
              <ToolbarBtn icon={IconAlignCenter} title="Align Center" onClick={() => exec("justifyCenter")} />
              <ToolbarBtn icon={IconAlignRight} title="Align Right" onClick={() => exec("justifyRight")} />
            </ToolbarGroup>
            <ToolbarDivider />
            <ToolbarGroup>
              <ToolbarBtn icon={IconList} title="Bullet List" onClick={() => exec("insertUnorderedList")} />
              <ToolbarBtn icon={IconListNumbers} title="Numbered List" onClick={() => exec("insertOrderedList")} />
            </ToolbarGroup>
            <ToolbarDivider />
            <ToolbarGroup>
              <ToolbarBtn
                icon={IconLink}
                title="Insert Link"
                onClick={() => { saveSelection(); setShowLinkModal(true); }}
              />
              <ToolbarBtn
                icon={IconPhoto}
                title="Insert Image"
                onClick={() => { saveSelection(); setShowMediaPicker(true); }}
              />
              <ToolbarBtn icon={IconMinus} title="Horizontal Rule" onClick={() => exec("insertHorizontalRule")} />
            </ToolbarGroup>
            <ToolbarDivider />
            <ToolbarGroup>
              <div className="relative">
                <ToolbarBtn
                  icon={IconPalette}
                  title="Text Color"
                  onClick={() => { saveSelection(); setShowColorPicker(!showColorPicker); }}
                />
                {showColorPicker && (
                  <div className="absolute top-full left-0 mt-1 bg-white dark:bg-[#131326] border border-gray-200 dark:border-gray-800 rounded-xl shadow-xl p-2 grid grid-cols-6 gap-1 z-50">
                    {COLORS.map((c) => (
                      <button
                        key={c}
                        onClick={() => { restoreSelection(); exec("foreColor", c); setShowColorPicker(false); }}
                        className="w-6 h-6 rounded-lg border border-gray-100 dark:border-transparent hover:scale-110 transition-transform cursor-pointer"
                        style={{ backgroundColor: c }}
                        title={c}
                      />
                    ))}
                  </div>
                )}
              </div>
            </ToolbarGroup>
          </div>
        )}

        {/* Editor Content */}
        <div className="min-h-[350px] sm:min-h-[400px]">
          {editorMode === "visual" && (
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              onInput={syncFromEditor}
              onBlur={syncFromEditor}
              className="p-4 sm:p-8 min-h-[350px] sm:min-h-[400px] outline-none prose prose-sm max-w-none text-gray-800 leading-relaxed
                [&_h1]:text-2xl [&_h1]:font-black [&_h1]:text-gray-900 [&_h1]:mb-3
                [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-gray-900 [&_h2]:mb-2
                [&_h3]:text-lg [&_h3]:font-bold [&_h3]:text-gray-900 [&_h3]:mb-2
                [&_p]:mb-3 [&_p]:leading-relaxed
                [&_a]:text-blue-600 [&_a]:underline
                [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-3
                [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-3
                [&_li]:mb-1
                [&_img]:rounded-lg [&_img]:max-w-full
                [&_hr]:border-gray-200 dark:border-gray-800 [&_hr]:my-4"
              data-placeholder="Start typing your email..."
            />
          )}

          {editorMode === "html" && (
            <textarea
              value={htmlContent}
              onChange={(e) => setHtmlContent(e.target.value)}
              className="w-full min-h-[350px] sm:min-h-[400px] p-4 sm:p-8 font-mono text-sm text-gray-800 bg-gray-50 dark:bg-[#1a1a32] outline-none resize-y"
              placeholder="<p>Write your HTML here...</p>"
            />
          )}

          {editorMode === "preview" && (
            <div className="p-4 sm:p-8 min-h-[350px] sm:min-h-[400px]">
              {htmlContent ? (
                <div className="max-w-lg mx-auto bg-white dark:bg-[#131326] border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden shadow-sm">
                  <div className="bg-gray-900 px-4 sm:px-6 py-3 sm:py-4">
                    <p className="text-white font-bold text-sm">{subject || "No subject"}</p>
                    <p className="text-gray-400 text-xs mt-1">From: {senderName} &lt;info@speui.org&gt;</p>
                  </div>
                  <div
                    className="p-4 sm:p-6 prose prose-sm max-w-none"
                    dangerouslySetInnerHTML={{ __html: htmlContent }}
                  />
                </div>
              ) : (
                <div className="flex items-center justify-center h-[250px] sm:h-[300px] text-gray-300 font-bold text-sm">
                  Nothing to preview yet. Start composing your email.
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Link Modal */}
      <AnimatePresence>
        {showLinkModal && (
          <ModalOverlay onClose={() => setShowLinkModal(false)}>
            <h3 className="text-lg font-black text-gray-900 dark:text-white mb-6">Insert Link</h3>
            <div className="space-y-4">
              <div>
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-2">URL</label>
                <input
                  type="url"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="w-full bg-gray-50 dark:bg-[#1a1a32] rounded-xl px-4 py-3 text-sm font-medium text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/10"
                  autoFocus
                />
              </div>
              <div>
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-2">
                  Display Text <span className="text-gray-300">(optional)</span>
                </label>
                <input
                  type="text"
                  value={linkText}
                  onChange={(e) => setLinkText(e.target.value)}
                  placeholder="Click here"
                  className="w-full bg-gray-50 dark:bg-[#1a1a32] rounded-xl px-4 py-3 text-sm font-medium text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/10"
                />
              </div>
              <button
                onClick={insertLink}
                disabled={!linkUrl.trim()}
                className="w-full bg-blue-600 text-white rounded-xl py-3 font-black text-xs uppercase tracking-widest hover:bg-blue-700 disabled:opacity-40 transition-all cursor-pointer"
              >
                Insert Link
              </button>
            </div>
          </ModalOverlay>
        )}
      </AnimatePresence>

      {/* Media Picker */}
      <MediaPickerModal
        isOpen={showMediaPicker}
        apiEndpoint={mediaEndpoint}
        onClose={() => setShowMediaPicker(false)}
        onSelect={handleMediaSelect}
      />
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   STEP 2: RECIPIENTS
   ═══════════════════════════════════════════════════════ */
function RecipientStep({
  recipients,
  totalCount,
  countLabel,
  loading,
  selectedIds,
  recipientSearch,
  setRecipientSearch,
  toggleRecipient,
  toggleAll,
  allFilteredSelected,
}: {
  recipients: Recipient[];
  totalCount: number;
  countLabel: string;
  loading: boolean;
  selectedIds: Set<string>;
  recipientSearch: string;
  setRecipientSearch: (v: string) => void;
  toggleRecipient: (id: string) => void;
  toggleAll: () => void;
  allFilteredSelected: boolean;
}) {
  return (
    <div className="space-y-6">
      {/* Selected chips */}
      {selectedIds.size > 0 && (
        <div className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm p-4 sm:p-8">
          <div className="flex items-center justify-between mb-3 sm:mb-4">
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
              Selected Recipients
            </label>
            <span className="text-[10px] font-black text-blue-600 dark:text-blue-400 uppercase tracking-widest bg-blue-50 dark:bg-blue-950/40 px-3 py-1 rounded-full">
              {selectedIds.size} selected
            </span>
          </div>
          <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto">
            {recipients
              .filter((r) => selectedIds.has(r.id))
              .map((r) => (
                <span
                  key={r.id}
                  className="inline-flex items-center gap-1.5 bg-blue-50 dark:bg-blue-950/40 text-blue-700 pl-3 pr-1.5 py-1.5 rounded-full text-xs font-bold"
                >
                  {r.email}
                  <button
                    onClick={() => toggleRecipient(r.id)}
                    className="p-0.5 rounded-full hover:bg-blue-200 transition-colors cursor-pointer"
                  >
                    <IconX size={12} />
                  </button>
                </span>
              ))}
          </div>
        </div>
      )}

      {/* Recipient List */}
      <div className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm overflow-hidden">
        <div className="p-4 sm:p-8 border-b border-gray-100 dark:border-transparent">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
            <div>
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1">
                Recipients
              </label>
              <p className="text-gray-500 text-xs font-medium">
                {countLabel}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={toggleAll}
                className={`flex items-center gap-2 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer ${
                  allFilteredSelected
                    ? "bg-blue-600 text-white"
                    : "bg-gray-50 dark:bg-[#1a1a32] text-gray-500 hover:bg-gray-100 dark:bg-gray-800"
                }`}
              >
                {allFilteredSelected ? <IconCheckbox size={13} /> : <IconSquare size={13} />}
                {allFilteredSelected ? "Deselect All" : "Select All"}
              </button>
            </div>
          </div>

          {/* Search */}
          <div className="relative mt-4">
            <IconSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-300" size={16} />
            <input
              type="text"
              value={recipientSearch}
              onChange={(e) => setRecipientSearch(e.target.value)}
              placeholder="Search by email..."
              className="w-full bg-gray-50 dark:bg-[#1a1a32] rounded-xl pl-11 pr-4 py-3 text-sm font-medium text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/10 placeholder-gray-300"
            />
            {recipientSearch && (
              <button
                onClick={() => setRecipientSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-gray-300 hover:text-gray-600 dark:text-gray-400 transition-colors cursor-pointer"
              >
                <IconX size={14} />
              </button>
            )}
          </div>
        </div>

        {/* List */}
        <div className="max-h-[400px] overflow-y-auto divide-y divide-gray-50 dark:divide-transparent">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <IconLoader2 className="animate-spin text-gray-300" size={24} />
            </div>
          ) : recipients.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-gray-400 font-bold text-sm">
                {recipientSearch ? "No recipients match your search" : "No recipients available"}
              </p>
            </div>
          ) : (
            recipients.map((r) => {
              const isSelected = selectedIds.has(r.id);
              const badgeColors = {
                green: "bg-green-50 dark:bg-green-950/40 text-green-600",
                amber: "bg-amber-50 dark:bg-amber-950/40 text-amber-600",
                blue: "bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400",
                gray: "bg-gray-50 dark:bg-[#1a1a32] text-gray-500",
              };
              return (
                <button
                  key={r.id}
                  onClick={() => toggleRecipient(r.id)}
                  className={`w-full flex items-center gap-3 sm:gap-4 px-4 sm:px-8 py-3.5 sm:py-4 text-left transition-all cursor-pointer ${
                    isSelected ? "bg-blue-50 dark:bg-blue-950/40/50" : "hover:bg-gray-50 dark:hover:bg-white/5 dark:bg-[#1a1a32]/50"
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-lg border-2 flex items-center justify-center shrink-0 transition-all ${
                      isSelected
                        ? "bg-blue-600 border-blue-600"
                        : "border-gray-200 dark:border-gray-800 bg-white dark:bg-[#131326]"
                    }`}
                  >
                    {isSelected && (
                      <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm text-gray-900 dark:text-white truncate">
                      {r.label || r.email}
                    </p>
                    {r.sublabel && (
                      <p className="text-[10px] text-gray-400 font-medium mt-0.5">{r.sublabel}</p>
                    )}
                    {r.label && (
                      <p className="text-[10px] text-gray-400 font-medium mt-0.5">{r.email}</p>
                    )}
                  </div>
                  {r.badge && (
                    <span
                      className={`text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full ${
                        badgeColors[r.badgeColor || "gray"]
                      }`}
                    >
                      {r.badge}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        {recipients.length > 0 && (
          <div className="px-4 sm:px-8 py-3 border-t border-gray-100 dark:border-transparent bg-gray-50 dark:bg-[#1a1a32]/30">
            <p className="text-[10px] text-gray-400 font-bold">
              Showing {recipients.length} of {totalCount} recipients
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   STEP 3: REVIEW & SEND
   ═══════════════════════════════════════════════════════ */
function ReviewStep({
  subject,
  htmlContent,
  selectedCount,
  sending,
  sendResult,
  sendError,
  deliveryProgress,
  onSend,
  senderName = "SPE-UI",
}: {
  subject: string;
  htmlContent: string;
  selectedCount: number;
  sending: boolean;
  sendResult: { queued: number; total: number; batchId: string } | null;
  sendError: string;
  deliveryProgress?: { sent: number; total: number } | null;
  onSend: () => void;
  senderName?: string;
}) {
  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm p-4 sm:p-6">
          <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1 sm:mb-2">Subject</p>
          <p className="font-bold text-gray-900 dark:text-white text-sm truncate">{subject}</p>
        </div>
        <div className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm p-4 sm:p-6">
          <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1 sm:mb-2">Recipients</p>
          <p className="font-bold text-gray-900 dark:text-white text-sm">{selectedCount} recipient{selectedCount !== 1 ? "s" : ""}</p>
        </div>
        <div className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm p-4 sm:p-6">
          <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1 sm:mb-2">From</p>
          <p className="font-bold text-gray-900 dark:text-white text-sm truncate">{senderName} &lt;info@speui.org&gt;</p>
        </div>
      </div>

      {/* Email Preview */}
      <div className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm overflow-hidden">
        <div className="px-4 sm:px-8 py-3.5 sm:py-4 border-b border-gray-100 dark:border-transparent flex items-center gap-2">
          <IconEye size={14} className="text-gray-400" />
          <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Email Preview</p>
        </div>
        <div className="p-4 sm:p-8">
          <div className="max-w-lg mx-auto bg-white dark:bg-[#131326] border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden shadow-sm">
            <div className="bg-gray-900 px-4 sm:px-6 py-3 sm:py-4">
              <p className="text-white font-bold text-sm">{subject}</p>
              <p className="text-gray-400 text-xs mt-1">From: {senderName} &lt;info@speui.org&gt;</p>
            </div>
            <div
              className="p-4 sm:p-6 prose prose-sm max-w-none"
              dangerouslySetInnerHTML={{ __html: htmlContent }}
            />
          </div>
        </div>
      </div>

      {/* Send Button / Result */}
      {!sendResult ? (
        <div className="bg-white dark:bg-[#131326] rounded-2xl sm:rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm p-4 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="font-bold text-gray-900 dark:text-white text-sm">Ready to send?</p>
              <p className="text-gray-500 text-xs mt-1">
                This will queue {selectedCount} email{selectedCount !== 1 ? "s" : ""} for delivery.
              </p>
            </div>
            <button
              onClick={onSend}
              disabled={sending}
              className="flex items-center justify-center gap-3 bg-blue-600 text-white px-8 sm:px-10 py-3.5 sm:py-4 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-blue-200 hover:bg-blue-700 transition-all disabled:opacity-50 cursor-pointer w-full sm:w-auto"
            >
              {sending ? (
                <>
                  <IconLoader2 size={16} className="animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <IconSend size={16} />
                  Send Campaign
                </>
              )}
            </button>
          </div>
          {sendError && (
            <div className="mt-4 flex items-center gap-2 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 px-4 py-3 rounded-xl">
              <IconAlertCircle size={16} />
              <p className="text-xs font-bold">{sendError}</p>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-[#131326] rounded-[2rem] border border-gray-100 dark:border-transparent shadow-sm p-8 sm:p-10 text-center">
          <div className="w-16 h-16 bg-emerald-50 dark:bg-emerald-950/40 rounded-3xl flex items-center justify-center mx-auto mb-6">
            <IconCircleCheck size={28} className="text-emerald-600" />
          </div>
          <h3 className="text-2xl font-black text-gray-900 dark:text-white mb-2">Campaign Queued!</h3>
          <p className="text-gray-500 font-medium mb-2">
            {sendResult.queued} email{sendResult.queued !== 1 ? "s" : ""} queued for delivery.
          </p>
          {deliveryProgress && (
            <div className="max-w-md mx-auto my-4 bg-gray-50 dark:bg-[#1a1a32] rounded-xl p-4 border border-gray-100 dark:border-transparent">
              <div className="flex justify-between text-xs font-bold text-gray-600 dark:text-gray-400 mb-1.5">
                <span>Delivering emails...</span>
                <span>{deliveryProgress.sent} / {deliveryProgress.total}</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-blue-600 h-2 transition-all duration-300 rounded-full"
                  style={{ width: `${Math.min(100, Math.round((deliveryProgress.sent / Math.max(1, deliveryProgress.total)) * 100))}%` }}
                />
              </div>
            </div>
          )}
          <p className="text-gray-400 text-xs">
            Emails are delivering now. You can leave this page at any time; delivery progress can be monitored and resumed in Email Analytics.
          </p>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   SHARED UI COMPONENTS
   ═══════════════════════════════════════════════════════ */

function ToolbarBtn({
  icon: Icon,
  title,
  onClick,
}: {
  icon: any;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={(e) => { e.preventDefault(); onClick(); }}
      title={title}
      className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 dark:bg-gray-800 hover:text-gray-800 transition-all"
    >
      <Icon size={15} />
    </button>
  );
}

function ToolbarGroup({ children }: { children: React.ReactNode }) {
  return <div className="flex items-center gap-0.5">{children}</div>;
}

function ToolbarDivider() {
  return <div className="w-px h-6 bg-gray-100 dark:bg-gray-800 mx-1" />;
}

function ModalOverlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[500] flex items-center justify-center p-6">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-gray-900/40 backdrop-blur-sm"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="relative bg-white dark:bg-[#131326] w-full max-w-md rounded-[2rem] border border-gray-100 dark:border-transparent p-8"
      >
        <button
          onClick={onClose}
          className="absolute top-6 right-6 text-gray-400 hover:text-gray-900 dark:text-white transition-colors"
        >
          <IconX size={18} />
        </button>
        {children}
      </motion.div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   EMAIL TEMPLATE WRAPPER & INLINE STYLING
   ═══════════════════════════════════════════════════════ */

/**
 * Inlines default styling parameters onto elements, ensuring we don't
 * overwrite custom styles (like colors) chosen in the rich text editor.
 */
function inlineStyles(html: string): string {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return html;
  }

  const div = document.createElement("div");
  div.innerHTML = html;

  const applyDefaultStyles = (el: HTMLElement, defaults: Record<string, string>) => {
    const existingStyle = el.getAttribute("style") || "";
    const styleMap: Record<string, string> = {};

    existingStyle.split(";").forEach((pair) => {
      const trimPair = pair.trim();
      if (!trimPair) return;
      const colonIndex = trimPair.indexOf(":");
      if (colonIndex === -1) return;
      const key = trimPair.substring(0, colonIndex).trim().toLowerCase();
      const val = trimPair.substring(colonIndex + 1).trim();
      styleMap[key] = val;
    });

    Object.entries(defaults).forEach(([key, val]) => {
      if (!(key.toLowerCase() in styleMap)) {
        styleMap[key.toLowerCase()] = val;
      }
    });

    const newStyle = Object.entries(styleMap)
      .map(([key, val]) => `${key}: ${val}`)
      .join("; ");
    el.setAttribute("style", newStyle);
  };

  div.querySelectorAll("h1").forEach((el) => {
    applyDefaultStyles(el as HTMLElement, {
      "font-size": "24px",
      "font-weight": "900",
      "color": "#111827",
      "margin-top": "0px",
      "margin-bottom": "12px",
      "line-height": "1.25",
      "font-family": "Arial, Helvetica, sans-serif"
    });
  });

  div.querySelectorAll("h2").forEach((el) => {
    applyDefaultStyles(el as HTMLElement, {
      "font-size": "20px",
      "font-weight": "700",
      "color": "#111827",
      "margin-top": "0px",
      "margin-bottom": "8px",
      "line-height": "1.3",
      "font-family": "Arial, Helvetica, sans-serif"
    });
  });

  div.querySelectorAll("h3").forEach((el) => {
    applyDefaultStyles(el as HTMLElement, {
      "font-size": "18px",
      "font-weight": "700",
      "color": "#111827",
      "margin-top": "0px",
      "margin-bottom": "8px",
      "line-height": "1.35",
      "font-family": "Arial, Helvetica, sans-serif"
    });
  });

  div.querySelectorAll("p").forEach((el) => {
    applyDefaultStyles(el as HTMLElement, {
      "font-size": "14px",
      "color": "#374151",
      "margin-top": "0px",
      "margin-bottom": "12px",
      "line-height": "1.6",
      "font-family": "Arial, Helvetica, sans-serif"
    });
  });

  div.querySelectorAll("a").forEach((el) => {
    applyDefaultStyles(el as HTMLElement, {
      "color": "#2563EB",
      "text-decoration": "underline"
    });
  });

  div.querySelectorAll("ul").forEach((el) => {
    applyDefaultStyles(el as HTMLElement, {
      "margin-top": "0px",
      "margin-bottom": "12px",
      "padding-left": "24px",
      "list-style-type": "disc"
    });
  });

  div.querySelectorAll("ol").forEach((el) => {
    applyDefaultStyles(el as HTMLElement, {
      "margin-top": "0px",
      "margin-bottom": "12px",
      "padding-left": "24px",
      "list-style-type": "decimal"
    });
  });

  div.querySelectorAll("li").forEach((el) => {
    applyDefaultStyles(el as HTMLElement, {
      "margin-bottom": "4px",
      "font-size": "14px",
      "color": "#374151",
      "line-height": "1.6",
      "font-family": "Arial, Helvetica, sans-serif"
    });
  });

  div.querySelectorAll("img").forEach((el) => {
    applyDefaultStyles(el as HTMLElement, {
      "max-width": "100%",
      "height": "auto",
      "border-radius": "8px",
      "margin-top": "8px",
      "margin-bottom": "8px",
      "display": "block"
    });
  });

  div.querySelectorAll("hr").forEach((el) => {
    applyDefaultStyles(el as HTMLElement, {
      "border": "0",
      "border-top": "1px solid #E5E7EB",
      "margin-top": "16px",
      "margin-bottom": "16px"
    });
  });

  return div.innerHTML;
}

function escapeTemplateHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function wrapInEmailTemplate(
  body: string,
  subject: string,
  includeUnsubscribe: boolean,
  senderName = "SPE-UI",
  footerText = "Society of Petroleum Engineers, University of Ibadan Student Chapter"
): string {
  const unsubscribeRow = includeUnsubscribe
    ? `<p style="margin:0; font-size:11px; color:#D1D5DB;">
                <a href="{{UNSUBSCRIBE_URL}}" style="color:#9CA3AF; text-decoration:underline;">Unsubscribe</a> from these emails.
              </p>`
    : "";

  const inlinedBody = inlineStyles(body);
  const safeSender = escapeTemplateHtml(senderName);
  const safeFooter = escapeTemplateHtml(footerText);

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeTemplateHtml(subject)}</title>
  <style>
    /* Prevent Windows/iOS font scaling or boosting */
    body, table, td, p, a, li, blockquote {
      -webkit-text-size-adjust: 100%;
      -ms-text-size-adjust: 100%;
    }
    /* Prevent Gmail mobile app from shrinking text size */
    div[style*="margin: 16px 0"] {
      margin: 0 !important;
    }
    /* Responsive layout overrides */
    @media only screen and (max-width: 600px) {
      .email-container {
        width: 100% !important;
        max-width: 100% !important;
      }
    }
  </style>
</head>
<body style="margin:0; padding:0; background:#ffffff; font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff; padding:32px 16px;">
    <tr>
      <td align="center">
        <table class="email-container" width="600" cellpadding="0" cellspacing="0" style="background:#ffffff; width:100%; max-width:600px;">
          <tr>
            <td style="padding:0 0 24px;">
              <p style="margin:0; font-size:11px; color:#9CA3AF; font-weight:600;">${safeSender}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 32px; font-size:14px; color:#374151; line-height:1.6;">
              ${inlinedBody}
            </td>
          </tr>
          <tr>
            <td style="border-top:1px solid #E5E7EB; padding:24px 0 0;">
              <p style="margin:0 0 8px; font-size:12px; color:#9CA3AF;">
                ${safeFooter}
              </p>
              ${unsubscribeRow}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

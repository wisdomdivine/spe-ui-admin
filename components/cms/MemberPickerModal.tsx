"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { IconSearch, IconX, IconCheck, IconUser, IconLoader2 } from "@tabler/icons-react";

interface Member {
  id: string;
  name: string;
  role: string;
  image_url: string | null;
}

interface MemberPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (member: Member) => void;
}

export default function MemberPickerModal({ isOpen, onClose, onSelect }: MemberPickerModalProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen && members.length === 0) {
      setLoading(true);
      fetch("/api/team")
        .then(r => r.ok ? r.json() : [])
        .then(data => setMembers(data))
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  }, [isOpen]);

  const filteredMembers = members.filter(m => 
    m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    m.role.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[300] flex items-center justify-center p-3 sm:p-6">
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
            className="relative bg-white dark:bg-[#131326] w-full max-w-lg rounded-2xl sm:rounded-[2.5rem] border border-gray-100 dark:border-transparent overflow-hidden flex flex-col max-h-[85vh]"
          >
            <div className="p-5 sm:p-8 border-b border-gray-50 flex items-center justify-between">
              <h2 className="text-lg sm:text-xl font-black text-gray-900 dark:text-white">Select Member</h2>
              <button onClick={onClose} className="p-2 hover:bg-gray-50 dark:hover:bg-white/5 dark:bg-[#1a1a32] rounded-xl transition-colors text-gray-400">
                <IconX size={20} />
              </button>
            </div>

            <div className="p-4 sm:p-6">
              <div className="relative">
                <IconSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-300" size={18} />
                <input 
                  type="text" 
                  placeholder="Search members..." 
                  className="w-full bg-gray-50 dark:bg-[#1a1a32] border-none rounded-2xl pl-12 pr-4 py-3 text-sm font-bold text-gray-900 dark:text-white outline-none placeholder-gray-300"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  autoFocus
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1 scrollbar-hide">
              {filteredMembers.map((member) => (
                <button
                  key={member.id}
                  onClick={() => onSelect(member)}
                  className="w-full p-3 sm:p-4 flex items-center gap-3 sm:gap-4 hover:bg-blue-50 dark:bg-blue-950/40/50 rounded-2xl transition-all group border border-transparent hover:border-blue-100"
                >
                  <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-gray-100 dark:bg-gray-800 overflow-hidden shrink-0 border border-gray-100 dark:border-transparent">
                    {member.image_url ? (
                      <img src={member.image_url} alt={member.name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-gray-400"><IconUser size={20} /></div>
                    )}
                  </div>
                  <div className="text-left flex-1 min-w-0">
                    <p className="text-sm font-black text-gray-900 dark:text-white truncate">{member.name}</p>
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest truncate">{member.role}</p>
                  </div>
                  <div className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                    <IconCheck size={16} className="text-blue-600 dark:text-blue-400" />
                  </div>
                </button>
              ))}
              {filteredMembers.length === 0 && (
                <div className="py-12 text-center text-gray-400">
                  <IconUser size={32} className="mx-auto mb-2 opacity-20" />
                  <p className="text-xs font-bold uppercase tracking-widest text-gray-300">No members found</p>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

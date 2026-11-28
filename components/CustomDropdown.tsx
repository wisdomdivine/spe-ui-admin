"use client";

import React, { useState, useRef, useEffect } from "react";
import { IconChevronDown, IconCheck } from "@tabler/icons-react";
import { motion, AnimatePresence } from "framer-motion";

export interface DropdownOption<T extends string | number> {
  value: T;
  label: string;
}

interface CustomDropdownProps<T extends string | number> {
  value: T;
  options: DropdownOption<T>[];
  onChange: (val: T) => void;
  icon?: React.ReactNode;
  className?: string;
  buttonClassName?: string;
  align?: "left" | "right";
  disabled?: boolean;
}

export default function CustomDropdown<T extends string | number>({
  value,
  options,
  onChange,
  icon,
  className = "",
  buttonClassName = "",
  align = "left",
  disabled = false,
}: CustomDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const selectedOption =
    options.find((o) => String(o.value) === String(value)) || options[0];

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={`w-full bg-white dark:bg-[#131326] border border-gray-200 dark:border-transparent rounded-2xl px-4 py-3 font-bold text-sm text-gray-700 dark:text-gray-200 flex items-center justify-between gap-3 focus:border-blue-500 outline-none transition-colors hover:bg-gray-50/80 dark:hover:bg-white/5 cursor-pointer disabled:opacity-50 disabled:pointer-events-none ${buttonClassName}`}
      >
        <div className="flex items-center gap-2 truncate">
          {icon}
          <span className="truncate">{selectedOption?.label}</span>
        </div>
        <IconChevronDown
          size={16}
          className={`text-gray-400 dark:text-gray-500 shrink-0 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.12 }}
            className={`absolute z-50 ${
              align === "right" ? "right-0" : "left-0"
            } mt-2 min-w-full w-max max-w-xs bg-white dark:bg-[#131326] border border-gray-100 dark:border-gray-800 rounded-2xl p-1.5 space-y-0.5 max-h-60 overflow-y-auto shadow-xl shadow-black/5 dark:shadow-black/40`}
          >
            {options.map((opt) => {
              const isSelected = String(opt.value) === String(value);
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer text-left ${
                    isSelected
                      ? "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400"
                      : "text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 hover:text-gray-950 dark:hover:text-white"
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && <IconCheck size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

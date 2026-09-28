"use client";

import { useTheme } from "next-themes";
import { IconSun, IconMoon } from "@tabler/icons-react";
import { useEffect, useState } from "react";

interface ThemeToggleProps {
  className?: string;
  collapsed?: boolean;
}

export default function ThemeToggle({ className = "", collapsed }: ThemeToggleProps) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  // Avoid hydration mismatch — only render after mount
  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return (
      <div
        className={`w-10 h-10 rounded-xl flex items-center justify-center ${className}`}
        aria-hidden="true"
      />
    );
  }

  const currentTheme = resolvedTheme || theme;
  const isDark = currentTheme === "dark";

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className={`w-10 h-10 p-2 text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-white/5 rounded-xl transition-colors flex items-center justify-center outline-none group ${className}`}
    >
      {isDark ? (
        <IconSun size={18} className="text-amber-400 group-hover:rotate-45 transition-transform duration-300" />
      ) : (
        <IconMoon size={18} className="text-gray-400 group-hover:text-gray-900 dark:text-white group-hover:-rotate-12 transition-transform duration-300" />
      )}
    </button>
  );
}

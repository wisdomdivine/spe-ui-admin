"use client";

import { useTheme } from "next-themes";
import { IconSun, IconMoon } from "@tabler/icons-react";
import { useEffect, useState } from "react";

export default function ThemeToggle({ collapsed }: { collapsed?: boolean }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  // Avoid hydration mismatch — only render after mount
  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return (
      <div className={`flex items-center ${collapsed ? "justify-center px-3 py-3" : "gap-4 px-8 py-3"}`}>
        <div className="w-5 h-5" />
      </div>
    );
  }

  const isDark = theme === "dark";

  return (
    <button
      onClick={() => setTheme(isDark ? "light" : "dark")}
      title={collapsed ? (isDark ? "Switch to light mode" : "Switch to dark mode") : undefined}
      className={`w-full flex items-center ${
        collapsed ? "justify-center px-3 py-3" : "gap-4 px-8 py-3"
      } text-gray-400 hover:text-blue-600 transition-all group overflow-hidden relative outline-none`}
    >
      <div className={`relative z-10 flex items-center ${collapsed ? "" : "gap-4"}`}>
        {isDark ? (
          <IconSun size={20} className="text-amber-400" />
        ) : (
          <IconMoon size={20} />
        )}
        {!collapsed && (
          <span className="font-black text-[10px] uppercase tracking-[0.2em]">
            {isDark ? "Light Mode" : "Dark Mode"}
          </span>
        )}
      </div>
      <div className="absolute inset-0 bg-blue-50 translate-y-full group-hover:translate-y-0 transition-transform duration-300" />
    </button>
  );
}

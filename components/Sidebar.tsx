"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { 
  IconLayoutDashboard, 
  IconCalendar, 
  IconFileText, 
  IconUserCircle, 
  IconUsers,
  IconChevronRight,
  IconPhoto,
  IconInbox,
  IconBriefcase,
  IconTrophy,
  IconX,
  IconChevronsLeft,
  IconChevronsRight,
  IconChartBar,
  IconChecklist,
  IconUserCheck,
  IconNews,
  IconMailCheck,
  IconDeviceGamepad2,
} from "@tabler/icons-react";
import { motion, AnimatePresence, LayoutGroup } from "framer-motion";
import LogoutButton from "./LogoutButton";
import ThemeToggle from "./ThemeToggle";

const SidebarItem = ({ 
  href, 
  icon: Icon, 
  label, 
  isActive,
  collapsed,
  onClick
}: { 
  href: string; 
  icon: any; 
  label: string; 
  isActive: boolean;
  collapsed?: boolean;
  onClick?: () => void;
}) => (
  <Link href={href} onClick={onClick} className="relative block select-none">
    <motion.div
      whileHover={{ x: collapsed ? 0 : 4 }}
      whileTap={{ scale: 0.98 }}
      title={collapsed ? label : undefined}
      className={`group relative flex items-center ${
        collapsed ? "justify-center px-3 py-4 rounded-2xl" : "justify-between px-6 py-4 rounded-[1.5rem]"
      } transition-colors duration-200 ${
        isActive 
          ? "text-white" 
          : "text-gray-400 dark:text-gray-400 hover:bg-gray-50/80 dark:hover:bg-white/5 hover:text-gray-900 dark:hover:text-white"
      }`}
    >
      {isActive && (
        <motion.div
          layoutId="sidebar-active-pill"
          className={`absolute inset-0 bg-blue-600 ${
            collapsed ? "rounded-2xl" : "rounded-[1.5rem]"
          } shadow-sm shadow-blue-500/20`}
          transition={{
            type: "spring",
            stiffness: 350,
            damping: 30,
          }}
        />
      )}
      <div className={`relative z-10 flex items-center ${collapsed ? "justify-center" : "space-x-4"}`}>
        <div className={`transition-transform duration-200 ${
          isActive ? "text-white scale-110" : "text-gray-400 group-hover:text-gray-900 dark:group-hover:text-white"
        }`}>
          <Icon size={20} strokeWidth={isActive ? 2.5 : 1.8} />
        </div>
        {!collapsed && (
          <span className={`text-xs uppercase tracking-widest transition-all duration-200 ${
            isActive ? "font-black text-white" : "font-bold text-gray-500 dark:text-gray-400 group-hover:text-gray-900 dark:group-hover:text-white"
          }`}>
            {label}
          </span>
        )}
      </div>
      {!collapsed && (
        <div className="relative z-10">
          <IconChevronRight 
            size={12} 
            strokeWidth={isActive ? 3 : 2}
            className={`transition-all duration-200 ${
              isActive 
                ? "text-white/80 translate-x-0 opacity-100" 
                : "text-gray-300 dark:text-gray-600 opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0"
            }`} 
          />
        </div>
      )}
    </motion.div>
  </Link>
);

// Role -> visible sidebar links
const ALL_ROLES = ["admin", "programs", "membership", "editorial", "dni", "overall", "partnership", "electoral"];

const ALL_MENU_ITEMS = [
  { href: "/", icon: IconLayoutDashboard, label: "Overview", roles: ALL_ROLES },
  { href: "/media", icon: IconPhoto, label: "Media", roles: ALL_ROLES },
  { href: "/leaderboard", icon: IconTrophy, label: "Leaderboard", roles: ALL_ROLES },
  { href: "/events", icon: IconCalendar, label: "Events", roles: ["admin", "programs", "membership"] },
  { href: "/blogs", icon: IconFileText, label: "Blogs", roles: ["admin", "editorial"] },
  { href: "/analytics", icon: IconChartBar, label: "Analytics", roles: ["admin", "editorial"] },
  { href: "/email-analytics", icon: IconMailCheck, label: "Email Stats", roles: ["admin", "editorial", "electoral"] },
  { href: "/submissions", icon: IconInbox, label: "Submissions", roles: ["admin", "editorial"] },
  { href: "/newsletter", icon: IconNews, label: "Newsletter", roles: ["admin", "editorial"] },
  { href: "/spotlight", icon: IconUserCircle, label: "Spotlight", roles: ["admin", "dni"] },
  { href: "/team", icon: IconUsers, label: "Team", roles: ["admin", "overall"] },
  { href: "/sponsors", icon: IconBriefcase, label: "Sponsors", roles: ["admin", "partnership"] },
  { href: "/elections", icon: IconChecklist, label: "Elections", roles: ["admin", "electoral"] },
  { href: "/voters", icon: IconUserCheck, label: "Voters", roles: ["admin", "electoral"] },
  { href: "/showdown", icon: IconDeviceGamepad2, label: "Showdown", roles: ALL_ROLES },
  // Guest isolated suite
  { href: "/guest/media", icon: IconPhoto, label: "Media", roles: ["guest"] },
  { href: "/guest/email-analytics", icon: IconMailCheck, label: "Email Stats", roles: ["guest"] },
  { href: "/guest/elections", icon: IconChecklist, label: "Elections", roles: ["guest"] },
  { href: "/guest/voters", icon: IconUserCheck, label: "Voters", roles: ["guest"] },
  { href: "/guest/profile", icon: IconUserCircle, label: "Profile", roles: ["guest", "admin"] },
];

interface SidebarProps {
  mobileOpen?: boolean;
  onMobileClose?: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

export default function Sidebar({ mobileOpen, onMobileClose, collapsed, onToggleCollapse }: SidebarProps) {
  const pathname = usePathname();
  const [role, setRole] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d?.user?.role) setRole(d.user.role); })
      .catch(() => {});
  }, []);

  // Close mobile sidebar on route change
  useEffect(() => {
    onMobileClose?.();
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  // Filter menu items based on the user's role (hide until role is loaded)
  const menuItems = role
    ? ALL_MENU_ITEMS.filter(item => item.roles.includes(role))
    : [];

  // Desktop sidebar content (supports collapsed)
  const desktopContent = (
    <>
      {/* Logo Area & Collapse Toggle */}
      <div className={`${collapsed ? "p-4 mb-2 flex flex-col items-center gap-2" : "p-8 lg:p-10 mb-4 lg:mb-6 flex items-center justify-between"}`}>
        {!collapsed && (
          <Link href={role === "guest" ? "/guest/media" : "/"} className="block">
            <h1 className="text-xl font-black text-gray-900 dark:text-white tracking-tight leading-none mb-1">SPEUI</h1>
            <p className="text-[10px] font-black text-blue-600 uppercase tracking-widest leading-none">
              {role === "guest" ? "Guest Admin" : "Admin Panel"}
            </p>
          </Link>
        )}
        <div className={`flex ${collapsed ? "flex-col" : "items-center"} gap-1`}>
          <ThemeToggle />
          <button
            onClick={onToggleCollapse}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={`p-2 text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-white/5 rounded-xl transition-colors flex items-center justify-center cursor-pointer ${collapsed ? "w-10 h-10" : ""}`}
          >
            {collapsed ? <IconChevronsRight size={18} /> : <IconChevronsLeft size={18} />}
          </button>
        </div>
      </div>

      {/* Navigation */}
      <LayoutGroup id="desktop-sidebar">
        <nav className={`flex-1 ${collapsed ? "px-2" : "px-4 lg:px-6"} space-y-2`}>
          {!collapsed && <p className="px-6 text-[10px] font-black text-gray-300 dark:text-gray-600 uppercase tracking-[0.2em] mb-4">Main Menu</p>}
          {menuItems.map((item) => (
            <SidebarItem
              key={item.href}
              href={item.href}
              icon={item.icon}
              label={item.label}
              isActive={pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href))}
              collapsed={collapsed}
            />
          ))}
        </nav>
      </LayoutGroup>

      {/* User Area */}
      <div>
        <LogoutButton collapsed={collapsed} />
      </div>
    </>
  );

  // Mobile sidebar content (always expanded)
  const mobileContent = (
    <>
      <div className="p-8 lg:p-10 mb-4 lg:mb-6 flex items-center justify-between">
        <Link href={role === "guest" ? "/guest/media" : "/"} onClick={onMobileClose} className="block">
          <h1 className="text-xl font-black text-gray-900 dark:text-white tracking-tight leading-none mb-1">SPEUI</h1>
          <p className="text-[10px] font-black text-blue-600 uppercase tracking-widest leading-none">
            {role === "guest" ? "Guest Admin" : "Admin Panel"}
          </p>
        </Link>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <button
            onClick={onMobileClose}
            className="lg:hidden p-2 text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-white/5 rounded-xl transition-colors flex items-center justify-center w-10 h-10 cursor-pointer"
          >
            <IconX size={20} />
          </button>
        </div>
      </div>

      <LayoutGroup id="mobile-sidebar">
        <nav className="flex-1 px-4 lg:px-6 space-y-2">
          <p className="px-6 text-[10px] font-black text-gray-300 dark:text-gray-600 uppercase tracking-[0.2em] mb-4">Main Menu</p>
          {menuItems.map((item) => (
            <SidebarItem
              key={item.href}
              href={item.href}
              icon={item.icon}
              label={item.label}
              isActive={pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href))}
              onClick={onMobileClose}
            />
          ))}
        </nav>
      </LayoutGroup>

      <div>
        <LogoutButton />
      </div>
    </>
  );

  return (
    <>
      {/* Desktop sidebar - always visible */}
      <aside
        className="hidden lg:flex h-screen bg-white dark:bg-[#0f0f1c] flex-col fixed top-0 left-0 z-40 overflow-y-auto scrollbar-hide transition-all duration-300 border-none"
        style={{ width: collapsed ? "5rem" : "20rem" }}
      >
        {desktopContent}
      </aside>

      {/* Mobile sidebar - overlay */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={onMobileClose}
              className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden"
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="fixed top-0 left-0 z-50 w-80 max-w-[85vw] h-screen bg-white dark:bg-[#0f0f1c] flex flex-col overflow-y-auto scrollbar-hide lg:hidden border-none"
            >
              {mobileContent}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

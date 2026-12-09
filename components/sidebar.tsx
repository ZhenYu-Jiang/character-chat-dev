"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AccountButton } from "./account-provider";
import { db } from "@/lib/data-store";
import { useAppStore } from "@/lib/store";
import type { World } from "@/lib/types";
import { WorldCoverIcon } from "./icons";
import {
  PanelLeftClose,
  PanelLeft,
  Plus,
  Settings,
  Database,
  Users,
  BookOpen,
} from "lucide-react";

export default function Sidebar() {
  const pathname = usePathname();
  const { sidebarOpen, toggleSidebar, setSidebarOpen } = useAppStore();
  const [worlds, setWorlds] = useState<World[]>([]);

  useEffect(() => {
    let active = true;
    const reload = (event?: Event) => { if (event instanceof CustomEvent && Array.isArray(event.detail) && !event.detail.includes("worlds")) return; void db.worlds.orderBy("updatedAt").reverse().toArray().then(rows => { if (active) setWorlds(rows); }).catch(console.error); };
    reload(); window.addEventListener("data-changed", reload); window.addEventListener("focus", reload);
    return () => { active = false; window.removeEventListener("data-changed", reload); window.removeEventListener("focus", reload); };
  }, []);
  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 767px)");
    const closeOnMobile = () => { if (mobile.matches) setSidebarOpen(false); };
    closeOnMobile(); mobile.addEventListener("change", closeOnMobile);
    return () => mobile.removeEventListener("change", closeOnMobile);
  }, [pathname, setSidebarOpen]);
  useEffect(() => {
    if (!sidebarOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setSidebarOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sidebarOpen, setSidebarOpen]);

  return (
    <>
    {sidebarOpen && <button aria-label="关闭导航" className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={() => setSidebarOpen(false)} />}
    <aside
      aria-label="主导航"
      className={`${
        sidebarOpen ? "w-64 visible" : "w-0 invisible"
      } fixed inset-y-0 left-0 z-50 md:relative transition-all duration-200 bg-gray-50 dark:bg-gray-900 border-r border-gray-200 dark:border-gray-800 flex flex-col overflow-hidden shrink-0`}
    >
      <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-800">
        <h1 className="font-bold text-lg whitespace-nowrap">CharacterChat Dev</h1>
        <button aria-label="收起导航" onClick={toggleSidebar} className="p-1 hover:bg-gray-200 dark:hover:bg-gray-800 rounded">
          <PanelLeftClose size={18} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        <div className="mb-2">
          <div className="flex items-center justify-between px-2 py-1">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">世界观</span>
            <Link
              href="/"
              className="p-1 hover:bg-gray-200 dark:hover:bg-gray-800 rounded text-gray-500"
              title="新建世界观"
            >
              <Plus size={14} />
            </Link>
          </div>

          {worlds.map((world) => (
            <Link
              key={world.id}
              href={`/worlds/${world.id}`}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                pathname === `/worlds/${world.id}` || pathname.startsWith(`/worlds/${world.id}/`)
                  ? "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300"
                  : "hover:bg-gray-200 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300"
              }`}
            >
              <WorldCoverIcon iconId={world.coverEmoji} size={18} />
              <span className="truncate">{world.name}</span>
            </Link>
          ))}

          {worlds.length === 0 && (
            <p className="text-xs text-gray-400 px-2 py-2">还没有世界观，点击 + 创建</p>
          )}
        </div>
      </div>

      <div className="p-2 border-t border-gray-200 dark:border-gray-800">
        <Link
          href="/novel"
          className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
            pathname.startsWith("/novel")
              ? "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300"
              : "hover:bg-gray-200 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300"
          }`}
        >
          <BookOpen size={16} />
          <span>小说</span>
        </Link>
        <Link
          href="/group-chat"
          className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
            pathname.startsWith("/group-chat")
              ? "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300"
              : "hover:bg-gray-200 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300"
          }`}
        >
          <Users size={16} />
          <span>群聊</span>
        </Link>
        <Link href="/data" className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${pathname === "/data" ? "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300" : "hover:bg-gray-200 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300"}`}>
          <Database size={16} /><span>数据管理</span>
        </Link>
        <Link
          href="/settings"
          className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
            pathname === "/settings"
              ? "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300"
              : "hover:bg-gray-200 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300"
          }`}
        >
          <Settings size={16} />
          <span>设置</span>
        </Link>
      </div>
      <AccountButton />
    </aside>
    </>
  );
}

export function SidebarToggle() {
  const { sidebarOpen, toggleSidebar } = useAppStore();
  if (sidebarOpen) return null;
  return (
    <button
      aria-label="展开导航"
      onClick={toggleSidebar}
      className="self-start m-2 shrink-0 p-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg shadow-sm hover:bg-gray-100 dark:hover:bg-gray-800"
    >
      <PanelLeft size={18} />
    </button>
  );
}

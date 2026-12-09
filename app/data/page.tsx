"use client";
import PassageSearch from "@/components/data/passage-search";
import LocalBackups from "@/components/data/local-backups";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BookOpen, ChevronLeft, ChevronRight, Database, Download, Globe2, MessageCircle, RefreshCw, Search, ShieldCheck, Trash2, Upload, Users, X } from "lucide-react";
import { useAccount } from "@/components/account-provider";
import { useDeletion } from "@/components/deletion-provider";
import ExportDialog from "@/components/import-export/export-dialog";
import ImportDialog from "@/components/import-export/import-dialog";
import { accountRequest } from "@/lib/data-store";
import { libraryKinds, type DataLibrary, type LibraryKind, type LibraryItem } from "@/lib/data-library";

const categories = {
  lorebook: { label:"世界书词条", icon:BookOpen, color:"bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300" },
  scenario: { label:"场景", icon:Globe2, color:"bg-cyan-50 text-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-300" },
  world: { label:"世界观", icon:Globe2, color:"bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300" },
  role: { label:"角色", icon:Users, color:"bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300" },
  conversation: { label:"单人对话", icon:MessageCircle, color:"bg-teal-50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-300" },
  group: { label:"群聊与剧情", icon:Users, color:"bg-violet-50 text-violet-600 dark:bg-violet-950/40 dark:text-violet-300" },
  novel: { label:"小说", icon:BookOpen, color:"bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300" },
};
const controlClass = "inline-flex items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 transition hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800";
const pageSize = 20;
const timestamp = (value: LibraryItem["updatedAt"]) => value ? new Date(value).getTime() : NaN;
export default function DataPage() {
  const account = useAccount(), openDeletion = useDeletion();
  const [library, setLibrary] = useState<DataLibrary | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [category, setCategory] = useState<LibraryKind | "all">("all"), [search, setSearch] = useState(""), [page, setPage] = useState(1);
  const [showImport, setShowImport] = useState(false), [showExport, setShowExport] = useState(false);
  const generation = useRef(0);
  const invalidatePending = useCallback(() => { generation.current++; }, []);
  const reload = useCallback(async () => {
    const version = ++generation.current; setLoading(true); setError("");
    try { const data: DataLibrary = await accountRequest("/api/data?view=library"); if (generation.current === version) setLibrary(data); }
    catch (error) { if (generation.current === version) setError(error instanceof Error ? error.message : "读取数据失败，请重试"); }
    finally { if (generation.current === version) setLoading(false); }
  }, []);
  useEffect(() => {
    void reload();
    const changed = (event: Event) => { if (!(event instanceof CustomEvent) || !Array.isArray(event.detail) || event.detail.some(table => table !== "settings" && table !== "ttsConfigs")) void reload(); };
    const focus = () => { void reload(); };
    window.addEventListener("data-changed", changed); window.addEventListener("focus", focus);
    return () => { invalidatePending(); window.removeEventListener("data-changed", changed); window.removeEventListener("focus", focus); };
  }, [reload, invalidatePending]);
  const worlds = useMemo(() => new Map(library?.items.filter(item => item.kind === "world").map(item => [item.id, item.name])), [library]);
  const roles = useMemo(() => new Map(library?.items.filter(item => item.kind === "role").map(item => [item.id, item.name])), [library]);
  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return (library?.items || []).filter(item => (category === "all" || item.kind === category) && (!query || [item.name, item.id, worlds.get(item.worldId || ""), roles.get(item.roleId || "")].join(" ").toLocaleLowerCase().includes(query)))
      .sort((a,b) => ((timestamp(b.updatedAt) || 0) - (timestamp(a.updatedAt) || 0)) || a.name.localeCompare(b.name, "zh-CN") || a.id.localeCompare(b.id));
  }, [library, category, search, worlds, roles]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize)), currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  function href(item: LibraryItem) {
    const id = encodeURIComponent(item.id), world = encodeURIComponent(item.worldId || ""), role = encodeURIComponent(item.roleId || "");
    if (item.kind === "world") return `/worlds/${id}`;
    if (item.kind === "novel") return `/novel/${id}`;
    if (item.kind === "group") return !item.worldId || worlds.has(item.worldId) ? `/group-chat/${id}` : null;
    if (!worlds.has(item.worldId || "")) return null;
    if (item.kind === "role") return `/worlds/${world}/roles/${id}`;
    if (item.kind === "lorebook") return `/worlds/${world}/lorebook#entry-${id}`;
    if (item.kind === "scenario") return roles.has(item.roleId || "") ? `/worlds/${world}/roles/${role}#scenario-${id}` : null;
    return roles.has(item.roleId || "") ? `/worlds/${world}/roles/${role}/chat/${id}` : null;
  }
  return <div className="flex-1 overflow-y-auto bg-gray-50/60 dark:bg-gray-950">
    <div className="mx-auto max-w-6xl px-4 py-7 sm:px-8 sm:py-10">
      <header className="mb-7 flex flex-wrap items-start justify-between gap-5">
        <div><div className="mb-2 flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400"><Database size={14} />我的创作资料</div><h1 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-100 sm:text-3xl">数据管理</h1><p className="mt-2 break-all text-sm leading-6 text-gray-500 dark:text-gray-400">整理、备份与清理当前账号 <span className="font-medium text-gray-700 dark:text-gray-200">{account?.username}</span> 的资料。</p></div>
        <div className="flex flex-wrap gap-2"><button onClick={() => setShowImport(true)} className={controlClass}><Upload size={16} />导入数据</button><button onClick={() => setShowExport(true)} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700"><Download size={16} />导出全部数据</button></div>
      </header>
      <div className="mb-7 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        {libraryKinds.map(kind => { const {label,icon:Icon,color} = categories[kind]; return <button key={kind} type="button" aria-label={`筛选${label}`} aria-pressed={category === kind} onClick={() => {setCategory(kind);setPage(1);}} className={`rounded-xl border bg-white p-4 text-left transition hover:border-blue-300 dark:bg-gray-900 dark:hover:border-blue-700 ${category === kind ? "border-blue-500 ring-1 ring-blue-500 dark:border-blue-400" : "border-gray-200 dark:border-gray-800"}`}><div className="mb-4 flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400"><span className={`rounded-lg p-2 ${color}`}><Icon size={16} /></span>{label}</div><span className="text-3xl font-semibold tabular-nums tracking-tight text-gray-900 dark:text-gray-100">{library ? library.counts[kind] : "—"}</span><span className="ml-2 text-xs text-gray-400">{kind === "novel" ? "部" : kind === "role" ? "位" : "个"}</span></button>; })}
      </div>
      <PassageSearch items={library?.items ?? []} href={href} />
      <section aria-label="创作资料列表" className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-4 dark:border-gray-800">
          <div><h2 className="font-semibold text-gray-900 dark:text-gray-100">资料库</h2><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">按最近更新排列，可进入原页面编辑。</p></div>
          <div className="flex w-full gap-2 sm:w-auto"><div className="relative min-w-0 flex-1 sm:w-72"><Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-3 text-gray-400" /><input type="search" aria-label="搜索创作资料" value={search} onChange={event => {setSearch(event.target.value);setPage(1);}} placeholder="搜索名称、所属世界观或编号" className="[&::-webkit-search-cancel-button]:hidden w-full rounded-lg border border-gray-200 bg-gray-50 py-2.5 pl-9 pr-8 text-sm outline-none focus:border-blue-500 dark:border-gray-700 dark:bg-gray-800" />{search && <button type="button" aria-label="清空搜索" onClick={() => {setSearch("");setPage(1);}} className="absolute right-1 top-1.5 rounded p-1.5 text-gray-400"><X size={15} /></button>}</div><button type="button" disabled={loading} aria-label="刷新资料" onClick={() => void reload()} className={controlClass}><RefreshCw size={16} className={loading ? "animate-spin" : ""} /></button></div>
        </div>
        <div aria-label="资料分类" className="flex gap-1 overflow-x-auto border-b border-gray-100 px-4 py-3 dark:border-gray-800">
          {(["all", ...libraryKinds] as const).map(kind => <button key={kind} type="button" aria-pressed={category === kind} onClick={() => {setCategory(kind);setPage(1);}} className={`shrink-0 rounded-lg px-3 py-2 text-xs font-medium ${category === kind ? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300" : "text-gray-500 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-800"}`}>{kind === "all" ? "全部资料" : categories[kind].label}<span className="ml-1.5 opacity-70">{library ? kind === "all" ? library.items.length : library.counts[kind] : "—"}</span></button>)}
        </div>
        {error && <div role="alert" className="flex flex-wrap items-center gap-3 bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-300"><span>{error}{library && "；下方暂时显示上次读取的资料。"}</span><button type="button" onClick={() => void reload()} className="underline">重新读取</button></div>}
        {loading && !library ? <p role="status" className="py-16 text-center text-sm text-gray-500">正在读取资料…</p> : !library ? <p className="py-12 text-center text-sm text-gray-500">资料暂不可用，请重试读取。</p> : !visible.length ? <div className="px-6 py-14 text-center"><Database size={30} className="mx-auto mb-4 text-gray-300 dark:text-gray-600" /><h3 className="font-medium">{search ? "没有找到匹配的资料" : "这里还没有资料"}</h3><p className="mt-2 text-sm text-gray-500 dark:text-gray-400">{search ? "试试其他名称，或清空搜索条件。" : "新建世界观开始创作，或导入已有的备份。"}</p>{!search && <Link href="/" className="mt-5 inline-flex items-center gap-1 text-sm text-blue-600 dark:text-blue-400">前往世界观<ArrowUpRight size={15} /></Link>}</div> : <ul aria-busy={loading} className="divide-y divide-gray-100 dark:divide-gray-800">
          {visible.map(item => { const {label,icon:Icon,color} = categories[item.kind], link = href(item); const parent = [worlds.get(item.worldId || ""), roles.get(item.roleId || "")].filter(Boolean).join(" / "); return <li key={`${item.kind}:${item.id}`} className="flex items-center gap-3 px-4 py-4 sm:gap-4 sm:px-5">
            <span className={`hidden shrink-0 rounded-xl p-3 sm:block ${color}`}><Icon size={19} /></span>
            <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="truncate text-sm font-medium text-gray-900 dark:text-gray-100" title={item.name}>{item.name}</span>{item.kind === "group" && <span className="shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-500 dark:bg-gray-800 dark:text-gray-400">{item.mode === "story" ? "剧情" : "群聊"}</span>}</div><p className="mt-1 truncate text-xs text-gray-500 dark:text-gray-400" title={parent}>{label}{parent && ` · ${parent}`}{!link && " · 关联资料缺失"}</p><p className="mt-1.5 text-[11px] text-gray-400">{item.updatedAt && Number.isFinite(timestamp(item.updatedAt)) ? new Date(item.updatedAt).toLocaleString("zh-CN", {year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"}) : "更新时间未知"}</p></div>
            <div className="flex shrink-0 items-center gap-1">{link && <Link href={link} aria-label={`打开${label} ${item.name}`} className="rounded-lg px-2.5 py-2 text-xs text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-gray-800">打开</Link>}<button type="button" aria-label={`删除${label} ${item.name}`} title="查看删除范围" onClick={() => openDeletion({kind:item.kind,id:item.id,label:item.name})} className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"><Trash2 size={16} /></button></div>
          </li>; })}
        </ul>}
        {library && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 px-4 py-3 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400"><span>共 {filtered.length} 项资料{filtered.length > pageSize && ` · 第 ${currentPage} / ${pages} 页`}</span><div className="flex gap-1"><button disabled={currentPage <= 1} aria-label="上一页资料" onClick={() => setPage(currentPage-1)} className="rounded-lg p-2 hover:bg-gray-100 disabled:opacity-30 dark:hover:bg-gray-800"><ChevronLeft size={16} /></button><button disabled={currentPage >= pages} aria-label="下一页资料" onClick={() => setPage(currentPage+1)} className="rounded-lg p-2 hover:bg-gray-100 disabled:opacity-30 dark:hover:bg-gray-800"><ChevronRight size={16} /></button></div></div>}
      </section>
      {library && <p className="mt-3 text-xs leading-6 text-gray-500 dark:text-gray-400">账号内另保存了 {library.messages} 条对话消息、{library.chapters} 个小说章节；可从对应对话或小说进入查看。</p>}
      <LocalBackups />
      <div className="mt-8">
        <section className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900"><h2 className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck size={17} className="text-teal-600 dark:text-teal-400" />检查与清理</h2><p className="mt-3 text-sm leading-6 text-gray-500 dark:text-gray-400">检查失去所属资料的消息、记忆和章节。先查看清理范围，再决定是否删除。</p><button type="button" onClick={() => openDeletion({kind:"orphans",id:"",label:"残留数据"})} className={controlClass + " mt-4"}>检查残留数据</button><p className="mt-3 text-xs leading-5 text-gray-400">删除前可使用上方「导出全部数据」保存备份。</p></section>
      </div>
    </div>
    {showImport && <ImportDialog onImported={() => void reload()} onClose={() => setShowImport(false)} />}
    {showExport && <ExportDialog onClose={() => setShowExport(false)} />}
  </div>;
}

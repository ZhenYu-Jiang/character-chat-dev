"use client";
import Link from "next/link";
import { useState } from "react";
import { accountRequest } from "@/lib/data-store";
import type { LibraryItem } from "@/lib/data-library";

type Hit = { kind: string; id: string; parent: string; excerpt: string; favorite: boolean };
export default function PassageSearch({ items, href }: { items: LibraryItem[]; href: (item: LibraryItem) => string | null }) {
  const [query, setQuery] = useState("");
  const [favorites, setFavorites] = useState(false);
  const [results, setResults] = useState<Hit[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function search(offset: number) {
    setBusy(true);
    setError("");
    try {
      const response = await accountRequest("/api/data", { method: "POST",
        body: JSON.stringify({ action: "search", query, favorites, offset }) });
      setResults(offset ? [...(results ?? []), ...response.items] : response.items);
      setMore(response.more);
    } catch (err) { setError(err instanceof Error ? err.message : "搜索失败"); }
    finally { setBusy(false); }
  }
  return <details className="mb-4 rounded-xl border bg-white p-4 text-sm dark:border-gray-800 dark:bg-gray-900">
    <summary className="cursor-pointer font-medium">搜索正文与收藏</summary>
    <form className="mt-3 flex flex-wrap items-center gap-3" onSubmit={e => { e.preventDefault(); void search(0); }}>
      <input type="search" maxLength={200} disabled={busy} value={query} onChange={e => {setQuery(e.target.value); setResults(null); setMore(false);}}
        placeholder="查找旁白、对话或小说正文" className="min-w-0 flex-auto rounded-lg border bg-transparent p-2" />
      <label><input type="checkbox" disabled={busy} checked={favorites} onChange={e => { setFavorites(e.target.checked); setResults(null); setMore(false); }} /> 只看收藏</label>
      <button disabled={busy || (!favorites && !query.trim())} className="rounded-lg bg-blue-600 px-3 py-2 text-white disabled:opacity-40">查找</button>
    </form>
    {error && <p role="alert" className="mt-2 text-red-600">{error}</p>}
    {results?.length === 0 && <p className="mt-3">没有匹配的内容</p>}
    {results?.map(hit => {
      const parent = items.find(item => item.kind === hit.kind && item.id === hit.parent);
      const url = parent && href(parent);
      const body = <><strong className="text-blue-600 dark:text-blue-400">{hit.favorite && "★ "}{parent?.name || "原资料已移除"}</strong><p className="break-words">{hit.excerpt}</p></>;
      return <div key={hit.kind + hit.id} className="mt-3 border-t pt-3 leading-6 dark:border-gray-700">
        {url ? <Link prefetch={false} href={url + "#passage-" + encodeURIComponent(hit.id)}>{body}</Link> : body}
      </div>;
    })}
    {more && <button disabled={busy} className="mt-3 text-blue-600" onClick={() => search(results?.length ?? 0)}>加载更多</button>}
  </details>;
}

"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { withDataTransaction } from "@/lib/data-store";
import type { Message, GroupMessage, NovelChapter } from "@/lib/types";

type Row = Message | GroupMessage | NovelChapter;
export default function FavoriteButton({ row, disabled, onChange }: {
  row: Row; disabled?: boolean; onChange: (value: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function toggle() {
    if (busy || disabled) return;
    setBusy(true);
    setError("");
    try {
      const favorite = !row.favorite;
      await withDataTransaction("rw", async db => {
        const table = "novelId" in row ? db.novelChapters : "groupConversationId" in row ? db.groupMessages : db.messages;
        const current = await table.get(row.id);
        if (current?.content !== row.content) throw new Error("内容已变化，请刷新后重试");
        await table.update(row.id, { favorite });
      });
      onChange(favorite);
    } catch (err) { setError(err instanceof Error ? err.message : "收藏失败"); }
    finally { setBusy(false); }
  }
  return <>
    <button type="button" aria-label={row.favorite ? "取消收藏" : "收藏此段"} aria-pressed={!!row.favorite}
      className="rounded p-1.5 text-amber-600 hover:bg-amber-50 disabled:opacity-50 dark:text-amber-400 dark:hover:bg-amber-950"
      disabled={busy || disabled} onClick={toggle}><Star size={15} fill={row.favorite ? "currentColor" : "none"} /></button>
    {error && <span className="text-xs text-red-600" role="alert">{error}</span>}
  </>;
}

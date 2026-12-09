"use client";
import { useState } from "react";
import { storyStateChanges } from "@/lib/story-diff";
import type { StoryState } from "@/lib/story-state";
export default function StateChanges({ before, after, unconfirmed }: { before?: StoryState; after?: StoryState; unconfirmed?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!after || unconfirmed) return null;
  const changes = storyStateChanges(before, after);
  return <details onToggle={event => setOpen(event.currentTarget.open)} className="mt-2 text-left text-xs text-gray-500 dark:text-gray-400">
    <summary className="cursor-pointer text-blue-600 dark:text-blue-400">本轮状态变化 · {changes.length} 项</summary>
    {open && (changes.length ? <ul className="mt-2 space-y-1">{changes.map((line, i) => <li key={i} className="whitespace-pre-wrap">{line}</li>)}</ul> : <p className="mt-1">没有记录到新的状态变化。</p>)}
  </details>;
}

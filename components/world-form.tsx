"use client";

import { useId, useRef, useState } from "react";
import type { World } from "@/lib/types";
import { StoryGuideFields } from "@/components/chat/story-guide-editor";
import { emptyStoryGuide, validStoryGuide, type StoryGuide } from "@/lib/story-guide";

const COVER_ICONS = [
  { id: "globe", label: "世界" },
  { id: "castle", label: "城堡" },
  { id: "rocket", label: "太空" },
  { id: "flower", label: "花园" },
  { id: "sword", label: "冒险" },
  { id: "crystal", label: "魔法" },
  { id: "wave", label: "海洋" },
  { id: "mountain", label: "山脉" },
  { id: "moon", label: "夜晚" },
  { id: "mask", label: "戏剧" },
  { id: "book", label: "书本" },
  { id: "palette", label: "艺术" },
  { id: "robot", label: "科技" },
];

function CoverIcon({ id, size = 24, color = "currentColor" }: { id: string; size?: number; color?: string }) {
  const p = { width: size, height: size, viewBox: "0 0 24 24", fill: "none" as const, stroke: color, strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (id) {
    case "globe":
      return <svg {...p}><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>;
    case "castle":
      return <svg {...p}><path d="M3 21V7l4-4 4 4V21"/><path d="M13 21V9l4-4 4 4v12"/><path d="M7 11h2"/><path d="M7 15h2"/><path d="M15 13h2"/><path d="M15 17h2"/><path d="M3 21h18"/></svg>;
    case "rocket":
      return <svg {...p}><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/></svg>;
    case "flower":
      return <svg {...p}><path d="M12 7.5a4.5 4.5 0 1 1 4.5 4.5M12 7.5A4.5 4.5 0 1 0 7.5 12M12 7.5V9m-4.5 3a4.5 4.5 0 1 0 4.5 4.5M7.5 12H9m7.5 0a4.5 4.5 0 1 1-4.5 4.5m4.5-4.5H15m-3 4.5V15"/><circle cx="12" cy="12" r="3"/></svg>;
    case "sword":
      return <svg {...p}><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="m16 8 5 5"/><path d="m15.5 12.5 2 2"/></svg>;
    case "crystal":
      return <svg {...p}><path d="M6 3h12l4 6-10 13L2 9Z"/><path d="M11 3 8 9l4 13 4-13-3-6"/><path d="M2 9h20"/></svg>;
    case "wave":
      return <svg {...p}><path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/></svg>;
    case "mountain":
      return <svg {...p}><path d="m8 3 4 8 5-5 5 15H2L8 3z"/></svg>;
    case "moon":
      return <svg {...p}><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>;
    case "mask":
      return <svg {...p}><path d="M2 10s2-4 5-4 5 4 5 4-2 4-5 4-5-4-5-4Z"/><path d="M22 10s-2-4-5-4-5 4-5 4 2 4 5 4 5-4 5-4Z"/><circle cx="7" cy="10" r="1"/><circle cx="17" cy="10" r="1"/><path d="M12 14v4"/></svg>;
    case "book":
      return <svg {...p}><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>;
    case "palette":
      return <svg {...p}><circle cx="13.5" cy="6.5" r=".5" fill={color}/><circle cx="17.5" cy="10.5" r=".5" fill={color}/><circle cx="8.5" cy="7.5" r=".5" fill={color}/><circle cx="6.5" cy="12.5" r=".5" fill={color}/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.555C21.965 6.012 17.461 2 12 2z"/></svg>;
    case "robot":
      return <svg {...p}><rect width="18" height="10" x="3" y="11" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" x2="8" y1="15" y2="15"/><line x1="16" x2="16" y1="15" y2="15"/></svg>;
    default:
      return <svg {...p}><circle cx="12" cy="12" r="10"/></svg>;
  }
}

export { CoverIcon, COVER_ICONS };

interface Props {
  initial?: World;
  onSave: (data: { name: string; description: string; coverEmoji: string; storyGuide: StoryGuide }) => void | Promise<void>;
  onCancel: () => void;
}

export default function WorldForm({ initial, onSave, onCancel }: Props) {
  const [name, setName] = useState(initial?.name || "");
  const [description, setDescription] = useState(initial?.description || "");
  const [coverIcon, setCoverIcon] = useState(initial?.coverEmoji || "globe");
  const [storyGuide, setStoryGuide] = useState(initial?.storyGuide ?? emptyStoryGuide);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const nameId = useId(), descriptionId = useId();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current || !name.trim()) return;
    if (!validStoryGuide(storyGuide)) { setError("请补齐资料来源的标题、HTTP(S) 链接和摘记，或移除空来源。"); return; }
    setError("");
    submitting.current = true; setSaving(true);
    try {
      await onSave({ name: name.trim(), description: description.trim(), coverEmoji: coverIcon, storyGuide });
    } catch (error) {
      setError("保存失败：" + (error instanceof Error ? error.message : "请重试"));
    } finally {
      submitting.current = false; setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} aria-label={initial ? "编辑世界观" : "创建世界观"} aria-busy={saving}>
      <fieldset disabled={saving} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">图标</label>
          <div className="flex flex-wrap gap-2">
            {COVER_ICONS.map((icon) => (
              <button
                key={icon.id}
                type="button"
                onClick={() => setCoverIcon(icon.id)}
                title={icon.label}
                className={`p-2 rounded-lg transition-colors ${
                  coverIcon === icon.id
                    ? "bg-blue-100 dark:bg-blue-900/30 ring-2 ring-blue-500"
                    : "hover:bg-gray-100 dark:hover:bg-gray-800"
                }`}
              >
                <CoverIcon id={icon.id} size={20} color={coverIcon === icon.id ? "#3b82f6" : "#9ca3af"} />
              </button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor={nameId} className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            名称 <span className="text-red-500">*</span>
          </label>
          <input
            id={nameId}
            required
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="例如：魔法大陆、赛博朋克2099"
            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
            autoFocus
          />
        </div>
        <div>
          <label htmlFor={descriptionId} className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">描述（选填）</label>
          <textarea
            id={descriptionId}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="简要描述这个世界的背景..."
            rows={3}
            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none resize-none"
          />
        </div>
        <details>
          <summary className="cursor-pointer text-sm text-blue-600 dark:text-blue-400">原作与本分支（可选）</summary>
          <div className="mt-3 space-y-3">
            <p className="text-xs text-gray-500">作为新剧情的初始资料，已打开的剧情保留各自副本。</p>
            <StoryGuideFields value={storyGuide} onChange={setStoryGuide} />
          </div>
        </details>
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onCancel} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors">
            取消
          </button>
          <button type="submit" disabled={saving || !name.trim()} className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
            {saving ? "保存中…" : initial ? "保存" : "创建"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

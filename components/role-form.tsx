"use client";

import { useRef, useState } from "react";
import type { Role } from "@/lib/types";
import { characterFields, type CharacterStateFields } from "@/lib/story-state";

interface Props {
  initial?: Role;
  onSave: (data: { name: string; avatar: string; systemPrompt: string; description: string; tags: string[]; initialState: CharacterStateFields }) => void | Promise<void>;
  onCancel: () => void;
}

const AVATAR_COLORS = [
  "#ef4444", "#f97316", "#eab308", "#22c55e", "#14b8a6",
  "#3b82f6", "#8b5cf6", "#ec4899", "#f43f5e", "#06b6d4",
  "#84cc16", "#a855f7", "#6366f1", "#0ea5e9", "#d946ef",
];

function AvatarSvg({ color, letter }: { color: string; letter: string }) {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
      <rect width="28" height="28" rx="14" fill={color} fillOpacity="0.15" />
      <rect x="1" y="1" width="26" height="26" rx="13" stroke={color} strokeWidth="1.5" />
      <text
        x="14"
        y="14"
        textAnchor="middle"
        dominantBaseline="central"
        fill={color}
        fontSize="13"
        fontWeight="600"
        fontFamily="system-ui"
      >
        {letter}
      </text>
    </svg>
  );
}

export { AVATAR_COLORS, AvatarSvg };

export default function RoleForm({ initial, onSave, onCancel }: Props) {
  const [name, setName] = useState(initial?.name || "");
  const [avatarColor, setAvatarColor] = useState(initial?.avatar || AVATAR_COLORS[0]);
  const [systemPrompt, setSystemPrompt] = useState(initial?.systemPrompt || "");
  const [initialState, setInitialState] = useState<CharacterStateFields>(initial?.initialState ?? {});
  const [description, setDescription] = useState(initial?.description || "");
  const [tagInput, setTagInput] = useState(initial?.tags.join(", ") || "");

  const submitting = useRef(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !systemPrompt.trim() || submitting.current) return;
    const tags = tagInput
      .split(/[,，]/)
      .map((t) => t.trim())
      .filter(Boolean);
    submitting.current = true;
    setSaving(true);
    setSaveError("");
    try {
      await onSave({ name: name.trim(), avatar: avatarColor, systemPrompt: systemPrompt.trim(), description: description.trim(), tags,
        initialState: Object.fromEntries(Object.entries(initialState).filter(([, value]) => value?.trim()).map(([key, value]) => [key, value!.trim()])),
      });
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "保存失败，请重试");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} aria-busy={saving}>
      <fieldset disabled={saving} className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
          头像颜色
        </label>
        <div className="flex flex-wrap gap-2">
          {AVATAR_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              onClick={() => setAvatarColor(color)}
              className={`p-0.5 rounded-full transition-all ${
                avatarColor === color
                  ? "ring-2 ring-offset-2 ring-blue-500 dark:ring-offset-gray-900"
                  : "hover:scale-110"
              }`}
            >
              <AvatarSvg color={color} letter={(name[0] || "A").toUpperCase()} />
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
          角色名称 <span className="text-red-500">*</span>
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="例如：艾莉丝、神秘商人"
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
          autoFocus
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
          人物长期资料 <span className="text-red-500">*</span>
          <span className="text-xs text-gray-400 ml-2">身份、背景、性格与说话风格</span>
        </label>
        <textarea
          aria-label="人物长期资料"
          value={systemPrompt}
          onChange={(e) => setSystemPrompt(e.target.value)}
          placeholder={`你是艾莉丝，一位来自魔法大陆的年轻女巫。\n性格特点：好奇心强、善良但有点冒失。\n说话风格：语气活泼，偶尔会用一些魔法术语。\n行为准则：永远不会伤害他人，遇到危险会优先保护同伴。`}
          rows={6}
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none resize-none font-mono text-sm"
        />
      </div>
      <details className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
        <summary className="cursor-pointer text-sm text-gray-700 dark:text-gray-300">开局状态（可选）</summary>
        <p className="mt-2 text-xs text-gray-500">伤势、衣物、物品和位置在这里填写。新剧情从这些状态开始，之后随剧情更新；已有对话保持原来的状态。旧人物资料中的混合描述可逐步移到这里。</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {Object.entries(characterFields).map(([key, label]) => <label key={key} className="text-xs text-gray-600 dark:text-gray-300">{label}
            <input aria-label={`开局${label}`} value={initialState[key as keyof CharacterStateFields] ?? ""} onChange={(event) => setInitialState({ ...initialState, [key]: event.target.value })} placeholder="未知可留空" className="mt-1 w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 p-2 text-gray-900 dark:text-gray-100" />
          </label>)}
        </div>
      </details>
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">简要描述</label>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="一句话描述这个角色"
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
          标签 <span className="text-xs text-gray-400">用逗号分隔</span>
        </label>
        <input
          type="text"
          value={tagInput}
          onChange={(e) => setTagInput(e.target.value)}
          placeholder="女巫, 魔法, 善良"
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
        />
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
        >
          取消
        </button>
        <button
          type="submit"
          disabled={!name.trim() || !systemPrompt.trim()}
          className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {initial ? "保存" : "创建"}
        </button>
      </div>
        {saveError && <p role="alert" className="text-sm text-red-600">{saveError}</p>}
      </fieldset>
    </form>
  );
}

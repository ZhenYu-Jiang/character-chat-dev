"use client";

import { useEffect, useState, useRef } from "react";
import { useDeletion } from "@/components/deletion-provider";
import { db } from "@/lib/data-store";
import { streamChat } from "@/lib/api-client";
import { useAppStore } from "@/lib/store";
import type { Novel, World, Role } from "@/lib/types";
import { v4 as uuid } from "uuid";
import Link from "next/link";
import { Plus, Trash2, BookOpen, Upload, Shield, Wand2 } from "lucide-react";
import { RoleAvatar } from "@/components/icons";

export default function NovelListPage() {
  const { settings } = useAppStore();
  const requestDeletion = useDeletion();
  const [novels, setNovels] = useState<Novel[]>([]);
  const [worlds, setWorlds] = useState<World[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState("");
  const [generating, setGenerating] = useState<"outline" | "characters" | null>(null);
  const [creating, setCreating] = useState(false);
  const submitting = useRef(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({
    title: "",
    worldId: "",
    roleIds: [] as string[],
    setting: "",
    outline: "",
    characters: "",
    targetChapters: 20,
    targetWordsPerChapter: 3000,
    referenceText: "",
    strictMode: false,
  });

  async function load() {
    const n = await db.novels.orderBy("updatedAt").reverse().toArray();
    setNovels(n);
    const w = await db.worlds.toArray();
    setWorlds(w);
    const r = await db.roles.toArray();
    setRoles(r);
  }

  useEffect(() => {
    load();
  }, []);

  async function generateField(field: "outline" | "characters") {
    if (!settings || !form.referenceText.trim() || submitting.current || request.current) return;
    const controller = new AbortController();
    request.current = controller; setGenerating(field); setError("");
    try {
      const content = await streamChat({ ...settings, temperature: 0.5, signal: controller.signal, onChunk() {},
        messages: [
          { role: "system", content: field === "outline" ? "根据提供的素材整理完整故事大纲，分阶段说明剧情。"
            : "从提供的素材中提取角色姓名、性格、背景与动机，未交代的资料不要补造。" },
          { role: "user", content: form.referenceText },
        ] });
      controller.signal.throwIfAborted();
      setForm(prev => ({ ...prev, [field]: content }));
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "生成失败，请重试");
    } finally {
      if (request.current === controller) { request.current = null; setGenerating(null); }
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim() || submitting.current || request.current) return;
    submitting.current = true; setCreating(true); setError("");
    const novel: Novel = {
      id: uuid(),
      title: form.title.trim(),
      worldId: form.worldId || undefined,
      roleIds: form.roleIds.length > 0 ? form.roleIds : undefined,
      setting: form.setting,
      outline: form.outline,
      characters: form.characters,
      targetChapters: form.targetChapters,
      targetWordsPerChapter: form.targetWordsPerChapter,
      referenceText: form.referenceText || undefined,
      strictMode: form.strictMode || undefined,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    try {
      await db.novels.add(novel);
      setShowCreate(false);
      setForm({ title: "", worldId: "", roleIds: [], setting: "", outline: "", characters: "", targetChapters: 20, targetWordsPerChapter: 3000, referenceText: "", strictMode: false });
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "创建小说失败，请重试"); }
    finally { submitting.current = false; setCreating(false); }
  }

  function handleDelete(id: string) {
    requestDeletion({ kind: "novel", id, label: novels.find((row) => row.id === id)?.title || "小说" }, load);
  }

  function toggleRole(id: string) {
    if (form.roleIds.includes(id)) {
      setForm({ ...form, roleIds: form.roleIds.filter((i) => i !== id) });
    } else {
      setForm({ ...form, roleIds: [...form.roleIds, id] });
    }
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-4xl mx-auto px-6 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">小说</h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              创建和管理你的小说项目
            </p>
          </div>
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            <Plus size={14} />
            新建小说
          </button>
        </div>

        {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
        {showCreate && (
          <div className="mb-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 shadow-sm">
            <h2 className="text-lg font-semibold mb-4 text-gray-900 dark:text-gray-100">创建小说</h2>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">小说标题</label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="例如：星河漫游者"
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">选择世界观（可选）</label>
                <select
                  value={form.worldId}
                  onChange={(e) => setForm({ ...form, worldId: e.target.value, roleIds: [] })}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm"
                >
                  <option value="">不使用现有世界观</option>
                  {worlds.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
              {form.worldId && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    选择角色 {form.roleIds.length > 0 && <span className="text-blue-500">已选 {form.roleIds.length} 个</span>}
                  </label>
                  <div className="space-y-1 max-h-32 overflow-y-auto border border-gray-200 dark:border-gray-700 rounded-lg p-2">
                    {roles.filter((r) => r.worldId === form.worldId).map((r) => (
                      <label
                        key={r.id}
                        className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={form.roleIds.includes(r.id)}
                          onChange={() => toggleRole(r.id)}
                          className="rounded"
                        />
                        <RoleAvatar color={r.avatar || "#6b7280"} name={r.name} size={20} />
                        <span className="text-sm text-gray-900 dark:text-gray-100">{r.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">世界观/设定</label>
                <textarea
                  value={form.setting}
                  onChange={(e) => setForm({ ...form, setting: e.target.value })}
                  placeholder="描述故事发生的世界、时代背景、规则设定..."
                  rows={4}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm resize-none"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300">故事大纲</label>
                  {settings && form.referenceText && (
                    <button
                      type="button"
                      aria-label="根据素材生成大纲"
                      disabled={!!generating || creating}
                      onClick={() => generateField("outline")}
                      className="text-xs text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1"
                    >
                      <Wand2 size={12} /> AI生成
                    </button>
                  )}
                </div>
                <textarea
                  disabled={generating === "outline" || creating}
                  value={form.outline}
                  onChange={(e) => setForm({ ...form, outline: e.target.value })}
                  placeholder="描述主线剧情、起承转合、关键转折点..."
                  rows={4}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm resize-none"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300">角色设定</label>
                  {settings && form.referenceText && (
                    <button
                      type="button"
                      aria-label="从素材提取角色"
                      disabled={!!generating || creating}
                      onClick={() => generateField("characters")}
                      className="text-xs text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1"
                    >
                      <Wand2 size={12} /> AI生成
                    </button>
                  )}
                </div>
                <textarea
                  disabled={generating === "characters" || creating}
                  value={form.characters}
                  onChange={(e) => setForm({ ...form, characters: e.target.value })}
                  placeholder="描述主要角色的外貌、性格、背景、动机..."
                  rows={4}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm resize-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">目标章节数</label>
                  <input
                    type="number"
                    value={form.targetChapters}
                    onChange={(e) => setForm({ ...form, targetChapters: parseInt(e.target.value) || 10 })}
                    min={1}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">每章字数</label>
                  <input
                    type="number"
                    value={form.targetWordsPerChapter}
                    onChange={(e) => setForm({ ...form, targetWordsPerChapter: parseInt(e.target.value) || 2000 })}
                    min={100}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">参考素材（上传TXT）</label>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".txt,.md"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = (ev) => {
                        const text = ev.target?.result as string;
                        setForm(prev => ({ ...prev, referenceText: (prev.referenceText + "\n" + text).trim() }));
                      };
                      reader.readAsText(file);
                    }}
                  />
                  <button
                    type="button"
                    disabled={!!generating || creating}
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800"
                  >
                    <Upload size={14} />
                    上传 TXT/MD
                  </button>
                  {form.referenceText && (
                    <span className="text-xs text-gray-400">{form.referenceText.length} 字符</span>
                  )}
                </div>
                <textarea
                  disabled={!!generating || creating}
                  value={form.referenceText}
                  onChange={(e) => setForm({ ...form, referenceText: e.target.value })}
                  placeholder="或直接粘贴参考文本（设定、灵感、范文...）"
                  rows={3}
                  className="mt-2 w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm resize-none"
                />
              </div>

              <div className="flex items-center gap-3 p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg">
                <Shield size={18} className="text-amber-600" />
                <div className="flex-1">
                  <div className="text-sm font-medium text-amber-800 dark:text-amber-300">严格模式</div>
                  <div className="text-xs text-amber-600 dark:text-amber-400">强制AI严格按照设定和大纲生成，不允许偏离</div>
                </div>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, strictMode: !form.strictMode })}
                  className={`relative w-10 h-6 rounded-full transition-colors ${
                    form.strictMode ? "bg-amber-500" : "bg-gray-300 dark:bg-gray-600"
                  }`}
                >
                  <div className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    form.strictMode ? "translate-x-[18px]" : "translate-x-[2px]"
                  }`} />
                </button>
              </div>
              {generating && <p role="status" className="text-sm text-purple-600">{generating === "outline" ? "正在生成故事大纲…" : "正在提取人物设定…"}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={creating} onClick={() => { request.current?.abort(); setError(""); setShowCreate(false); }}
                  className="px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={!!generating || creating || !form.title.trim()}
                  className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                >
                  创建
                </button>
              </div>
            </form>
          </div>
        )}

        {novels.length > 0 ? (
          <div className="space-y-2">
            {novels.map((novel) => (
              <div
                key={novel.id}
                className="group flex items-center justify-between p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
              >
                <Link href={`/novel/${novel.id}`} className="flex items-center gap-3 flex-1 min-w-0">
                  <BookOpen size={20} className="text-purple-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-medium text-sm text-gray-900 dark:text-gray-100 truncate">
                      {novel.title}
                    </div>
                    <div className="text-xs text-gray-400 flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded text-xs bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400">
                        {novel.targetChapters} 章
                      </span>
                      <span>{novel.targetWordsPerChapter} 字/章</span>
                      <span>{new Date(novel.updatedAt).toLocaleString("zh-CN")}</span>
                    </div>
                  </div>
                </Link>
                <button
                  onClick={() => handleDelete(novel.id)}
                  aria-label={`删除小说 ${novel.title}`}
                  className="p-1.5 hover:bg-red-100 dark:hover:bg-red-900/30 rounded-lg text-red-500"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          !showCreate && (
            <div className="text-center py-16">
              <div className="mb-3 flex justify-center">
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-gray-300 dark:text-gray-600">
                  <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
                </svg>
              </div>
              <h3 className="text-lg font-semibold text-gray-700 dark:text-gray-300 mb-2">
                还没有小说
              </h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                创建你的第一部小说，设置世界观、大纲和角色
              </p>
              <button
                onClick={() => setShowCreate(true)}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
              >
                创建小说
              </button>
            </div>
          )
        )}
      </div>
    </div>
  );
}
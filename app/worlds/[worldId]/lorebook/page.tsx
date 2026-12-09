"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useDeletion } from "@/components/deletion-provider";
import { db, withDataTransaction } from "@/lib/data-store";
import type { LorebookEntry, World } from "@/lib/types";
import { v4 as uuid } from "uuid";
import { ArrowLeft, Plus, Trash2, Pencil, ToggleLeft, ToggleRight } from "lucide-react";

export default function LorebookPage() {
  const params = useParams();
  const worldId = params.worldId as string;

  const requestDeletion = useDeletion();
  const [world, setWorld] = useState<World | null>(null);
  const [entries, setEntries] = useState<LorebookEntry[]>([]);
  const [editing, setEditing] = useState<LorebookEntry | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  const load = useCallback(async () => {
    const w = await db.worlds.get(worldId);
    setWorld(w ?? null);
    const e = await db.lorebookEntries
      .where("worldId")
      .equals(worldId)
      .reverse()
      .sortBy("updatedAt");
    setEntries(e);
  }, [worldId]);

  useEffect(() => {
    void load().catch(err => setError(err instanceof Error ? err.message : "读取世界书失败"));
  }, [load]);

  useEffect(() => {
    const target = entries.find(item => location.hash === "#entry-" + encodeURIComponent(item.id));
    if (target) document.getElementById("entry-" + target.id)?.scrollIntoView({ block: "center" });
  }, [entries]);

  const [form, setForm] = useState({
    name: "",
    keywords: "",
    content: "",
    priority: 0,
    enabled: true,
    constant: false,
  });

  function resetForm() {
    setError("");
    setForm({ name: "", keywords: "", content: "", priority: 0, enabled: true, constant: false });
    setEditing(null);
    setShowForm(false);
  }

  function startEdit(entry: LorebookEntry) {
    setForm({
      name: entry.name,
      keywords: entry.keywords.join(", "),
      content: entry.content,
      priority: entry.priority,
      enabled: entry.enabled,
      constant: entry.constant,
    });
    setEditing(entry);
    setShowForm(true);
  }

  const keywords = [...new Set(form.keywords.split(/[,，、;；\n]/u).map(k => k.trim()).filter(Boolean))];
  const missingTrigger = form.enabled && !form.constant && !keywords.length;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (saving.current || !form.name.trim() || !form.content.trim() || missingTrigger) return;

    const entry: LorebookEntry = {
      id: editing?.id || uuid(),
      worldId,
      name: form.name.trim(),
      keywords,
      content: form.content.trim(),
      priority: form.priority,
      enabled: form.enabled,
      constant: form.constant,
      createdAt: editing?.createdAt || new Date(),
      updatedAt: new Date(),
    };
    saving.current = true; setBusy(true); setError("");
    try {
      await withDataTransaction("rw", async db => {
        if (!await db.worlds.get(worldId)) throw new Error("所属世界观已删除");
        if (editing) {
          const current = await db.lorebookEntries.get(entry.id);
          if (!current || current.worldId !== worldId) throw new Error("词条已删除，请刷新列表");
          if (+new Date(current.updatedAt) !== +new Date(editing.updatedAt)) throw new Error("词条已被修改，请重新打开编辑");
          await db.lorebookEntries.put(entry);
        } else await db.lorebookEntries.add(entry);
      });
      resetForm();
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "保存失败，请重试"); }
    finally { saving.current = false; setBusy(false); }
  }

  function handleDelete(id: string) {
    requestDeletion({ kind: "lorebook", id, label: entries.find((row) => row.id === id)?.name || "世界书词条" }, async () => { if (editing?.id === id) resetForm(); await load(); });
  }

  async function toggleEnabled(entry: LorebookEntry) {
    if (!entry.enabled && !entry.constant && !entry.keywords.some(k => k.trim())) {
      startEdit(entry); setError("请先添加触发关键词，或选择始终注入后启用"); return;
    }
    setError("");
    try {
      if (!await db.lorebookEntries.update(entry.id, { enabled: !entry.enabled, updatedAt: new Date() })) throw new Error("词条已删除");
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "更新失败，请重试"); }
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-4xl mx-auto px-6 py-8">
        <Link
          href={`/worlds/${worldId}`}
          className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 mb-4"
        >
          <ArrowLeft size={14} />
          返回世界观
        </Link>

        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
              世界书 {world && `- ${world.name}`}
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              定义世界知识，当对话中出现关键词时自动注入相关上下文
            </p>
          </div>
          <button
            onClick={() => {
              resetForm();
              setShowForm(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Plus size={14} />
            新建词条
          </button>
        </div>

        {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
        {showForm && (
          <div className="mb-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 shadow-sm">
            <h2 className="text-lg font-semibold mb-4 text-gray-900 dark:text-gray-100">
              {editing ? "编辑词条" : "新建词条"}
            </h2>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  名称 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="例如：霍格沃茨"
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none text-sm"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  触发关键词 <span className="text-xs text-gray-400">用逗号、顿号或分号分隔</span>
                </label>
                <input
                  type="text"
                  value={form.keywords}
                  onChange={(e) => setForm({ ...form, keywords: e.target.value })}
                  placeholder="hogwarts, 霍格沃茨, 魔法学校"
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none text-sm"
                  disabled={form.constant}
                />
                {missingTrigger && <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">启用时需要关键词，也可以选择「始终注入」。</p>}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  内容 <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={form.content}
                  onChange={(e) => setForm({ ...form, content: e.target.value })}
                  placeholder="此词条被触发时注入到上下文中的内容..."
                  rows={4}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none resize-none text-sm font-mono"
                />
              </div>
              <div className="flex items-center gap-6">
                <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                  <input
                    type="checkbox"
                    checked={form.constant}
                    onChange={(e) => setForm({ ...form, constant: e.target.checked })}
                    className="rounded"
                  />
                  始终注入（忽略关键词匹配）
                </label>
                <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                  <input
                    type="checkbox"
                    checked={form.enabled}
                    onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                    className="rounded"
                  />
                  启用
                </label>
                <div className="flex items-center gap-2">
                  <label className="text-sm text-gray-700 dark:text-gray-300">优先级</label>
                  <input
                    type="number"
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: parseInt(e.target.value) || 0 })}
                    className="w-20 px-2 py-1 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={busy || !form.name.trim() || !form.content.trim() || missingTrigger}
                  className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                >
                  {editing ? "保存" : "创建"}
                </button>
              </div>
            </form>
          </div>
        )}

        {entries.length > 0 ? (
          <div className="space-y-2">
            {entries.map((entry) => (
              <div
                key={entry.id} id={"entry-" + entry.id}
                className={`group flex items-start justify-between p-4 bg-white dark:bg-gray-900 border rounded-xl transition-colors ${
                  entry.enabled
                    ? "border-gray-200 dark:border-gray-700"
                    : "border-gray-200 dark:border-gray-700 opacity-60"
                }`}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-medium text-sm text-gray-900 dark:text-gray-100">
                      {entry.name}
                    </span>
                    {entry.constant && (
                      <span className="px-1.5 py-0.5 text-xs bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 rounded">
                        常驻
                      </span>
                    )}
                    <span className="text-xs text-gray-400">优先级: {entry.priority}</span>
                  </div>
                  {entry.keywords.length > 0 && (
                    <div className="flex flex-wrap gap-1 mb-1">
                      {entry.keywords.map((kw) => (
                        <span
                          key={kw}
                          className="px-1.5 py-0.5 text-xs bg-gray-100 dark:bg-gray-800 text-gray-500 rounded"
                        >
                          {kw}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2 font-mono">
                    {entry.content}
                  </p>
                </div>
                <div className="flex items-center gap-1 transition-opacity ml-2">
                  <button
                    onClick={() => toggleEnabled(entry)}
                    className={`p-1.5 rounded-lg ${
                      entry.enabled
                        ? "text-green-500 hover:bg-green-100 dark:hover:bg-green-900/30"
                        : "text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
                    }`}
                    title={entry.enabled ? "禁用" : "启用"}
                  >
                    {entry.enabled ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                  </button>
                  <button
                    aria-label={`编辑世界书词条 ${entry.name}`}
                    onClick={() => startEdit(entry)}
                    className="p-1.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={() => handleDelete(entry.id)}
                  aria-label={`删除世界书词条 ${entry.name}`}
                    className="p-1.5 text-red-500 hover:bg-red-100 dark:hover:bg-red-900/30 rounded-lg"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          !showForm && (
            <div className="text-center py-16">
              <div className="mb-3 flex justify-center">
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-gray-300 dark:text-gray-600">
                  <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>
                </svg>
              </div>
              <h3 className="text-lg font-semibold text-gray-700 dark:text-gray-300 mb-2">
                世界书为空
              </h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                添加词条来定义这个世界的知识，当对话中提到相关关键词时会自动注入
              </p>
              <button
                onClick={() => setShowForm(true)}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
              >
                添加词条
              </button>
            </div>
          )
        )}
      </div>
    </div>
  );
}

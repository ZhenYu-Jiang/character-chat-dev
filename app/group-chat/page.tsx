"use client";

import { useEffect, useState, useRef } from "react";
import { useDeletion } from "@/components/deletion-provider";
import { db, withDataTransaction } from "@/lib/data-store";
import type { GroupConversation, Role, World } from "@/lib/types";
import { v4 as uuid } from "uuid";
import { Plus, Trash2, MessageCircle, BookOpen } from "lucide-react";
import Link from "next/link";
import { RoleAvatar } from "@/components/icons";
import { loadGroupConversationSummaries, type GroupConversationSummary } from "@/lib/group-conversations";
import GroupConversationProgress from "@/components/group-conversation-progress";

export default function GroupChatListPage() {
  const requestDeletion = useDeletion();
  const [groupConvs, setGroupConvs] = useState<GroupConversation[]>([]);
  const [worlds, setWorlds] = useState<World[]>([]);
  const [allRoles, setAllRoles] = useState<Role[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [summaries, setSummaries] = useState<Record<string, GroupConversationSummary>>({});
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const creatingRef = useRef(false);
  const [form, setForm] = useState({
    worldId: "",
    title: "",
    mode: "chat" as "chat" | "story",
    memberRoleIds: [] as string[],
  });

  async function load() {
    const gc = await db.groupConversations.orderBy("updatedAt").reverse().toArray();
    setSummaries(await loadGroupConversationSummaries(gc.map((conversation) => conversation.id)));
    setGroupConvs(gc);
    const w = await db.worlds.toArray();
    setWorlds(w);
    const r = await db.roles.toArray();
    setAllRoles(r);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (creatingRef.current || !form.title.trim() || form.memberRoleIds.length < 2) return;
    creatingRef.current = true;
    setCreating(true);
    setCreateError("");
    const gc: GroupConversation = {
      id: uuid(),
      worldId: form.worldId,
      title: form.title.trim(),
      mode: form.mode,
      memberRoleIds: form.memberRoleIds,
      currentTurnIndex: 0,
      speakerSettings: { mode: "natural", mutedRoleIds: [] },
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    try {
      await withDataTransaction("rw", async db => {
        const roles = await db.roles.where("id").anyOf(gc.memberRoleIds).toArray();
        if (roles.length !== gc.memberRoleIds.length || (gc.worldId &&
            (!await db.worlds.get(gc.worldId) || roles.some(role => role.worldId !== gc.worldId)))) {
          throw new Error("所选世界观或角色已变化，请重新选择成员");
        }
        await db.groupConversations.add(gc);
      });
      setShowCreate(false);
      setForm({ worldId: "", title: "", mode: "chat", memberRoleIds: [] });
      await load();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "创建失败，请重试");
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  }

  function handleDelete(id: string) {
    requestDeletion({ kind: "group", id, label: groupConvs.find((row) => row.id === id)?.title || "群聊" }, load);
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-4xl mx-auto px-6 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">群聊</h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              你编排剧情，模型扮演角色
            </p>
          </div>
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            <Plus size={14} />
            新建群聊
          </button>
        </div>

        {createError && <p role="alert" className="text-sm text-red-600 dark:text-red-400 mb-4">{createError}</p>}
        {showCreate && (
          <div className="mb-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 shadow-sm">
            <h2 className="text-lg font-semibold mb-4 text-gray-900 dark:text-gray-100">创建群聊</h2>
            <form onSubmit={handleCreate} className="space-y-4">
              {/* Mode selection */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">模式</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, mode: "chat" })}
                    className={`flex items-center gap-3 p-3 rounded-lg border transition-colors text-left ${
                      form.mode === "chat"
                        ? "border-blue-500 bg-blue-50 dark:bg-blue-950/30"
                        : "border-gray-300 dark:border-gray-600 hover:border-gray-400"
                    }`}
                  >
                    <MessageCircle size={20} className={form.mode === "chat" ? "text-blue-500" : "text-gray-400"} />
                    <div>
                      <div className={`text-sm font-medium ${form.mode === "chat" ? "text-blue-700 dark:text-blue-300" : "text-gray-700 dark:text-gray-300"}`}>群聊模式</div>
                      <div className="text-xs text-gray-400">像微信群一样角色之间自由聊天</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, mode: "story" })}
                    className={`flex items-center gap-3 p-3 rounded-lg border transition-colors text-left ${
                      form.mode === "story"
                        ? "border-purple-500 bg-purple-50 dark:bg-purple-950/30"
                        : "border-gray-300 dark:border-gray-600 hover:border-gray-400"
                    }`}
                  >
                    <BookOpen size={20} className={form.mode === "story" ? "text-purple-500" : "text-gray-400"} />
                    <div>
                      <div className={`text-sm font-medium ${form.mode === "story" ? "text-purple-700 dark:text-purple-300" : "text-gray-700 dark:text-gray-300"}`}>剧情模式</div>
                      <div className="text-xs text-gray-400">你当导演，控制剧情走向</div>
                    </div>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">筛选世界观（可选）</label>
                <select
                  value={form.worldId}
                  onChange={event => {
                    const worldId = event.target.value;
                    setForm(prev => ({ ...prev, worldId, memberRoleIds: worldId
                      ? prev.memberRoleIds.filter(id => allRoles.some(role => role.id === id && role.worldId === worldId))
                      : prev.memberRoleIds }));
                  }}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm"
                >
                  <option value="">全部世界观（可混合不同世界的角色）</option>
                  {worlds.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  {form.mode === "chat" ? "群聊标题" : "剧情标题"}
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder={form.mode === "chat" ? "例如：魔法学院闲聊" : "例如：勇者与魔王的对决"}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  选择角色 (至少2个) {form.memberRoleIds.length > 0 && <span className="text-blue-500">已选 {form.memberRoleIds.length} 个</span>}
                </label>
                <div className="space-y-3 max-h-64 overflow-y-auto border border-gray-200 dark:border-gray-700 rounded-lg p-2">
                  {(form.worldId
                    ? worlds.filter((w) => w.id === form.worldId)
                    : worlds
                  ).map((w) => {
                    const worldRoles = allRoles.filter((r) => r.worldId === w.id);
                    if (worldRoles.length === 0) return null;
                    return (
                      <div key={w.id}>
                        <div className="text-xs font-medium text-gray-400 dark:text-gray-500 px-2 py-1 sticky top-0 bg-white dark:bg-gray-900">
                          {w.name}
                        </div>
                        {worldRoles.map((r) => (
                          <label
                            key={r.id}
                            className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={form.memberRoleIds.includes(r.id)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setForm({ ...form, memberRoleIds: [...form.memberRoleIds, r.id] });
                                } else {
                                  setForm({
                                    ...form,
                                    memberRoleIds: form.memberRoleIds.filter((id) => id !== r.id),
                                  });
                                }
                              }}
                              className="rounded"
                            />
                            <RoleAvatar color={r.avatar || "#6b7280"} name={r.name} size={24} />
                            <span className="text-sm text-gray-900 dark:text-gray-100">{r.name}</span>
                          </label>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  disabled={creating}
                  className="px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={creating || !form.title.trim() || form.memberRoleIds.length < 2}
                  className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                >
                  {creating ? "正在创建…" : "创建"}
                </button>
              </div>
            </form>
          </div>
        )}

        {groupConvs.length > 0 ? (
          <div className="space-y-2">
            {groupConvs.map((gc) => (
              <div
                key={gc.id}
                className="group flex items-center justify-between p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
              >
                <Link href={`/group-chat/${gc.id}`} className="flex items-center gap-3 flex-1 min-w-0">
                  {gc.mode === "story" ? (
                    <BookOpen size={20} className="text-purple-500 shrink-0" />
                  ) : (
                    <MessageCircle size={20} className="text-blue-500 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="font-medium text-sm text-gray-900 dark:text-gray-100 truncate">
                      {gc.title}
                    </div>
                    <div className="text-xs text-gray-400 flex flex-wrap items-center gap-2">
                      <span className={`px-1.5 py-0.5 rounded text-xs ${
                        gc.mode === "story"
                          ? "bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400"
                          : "bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400"
                      }`}>
                        {gc.mode === "story" ? "剧情" : "群聊"}
                      </span>
                      <span>{gc.memberRoleIds.length} 个角色</span>
                    </div>
                    <GroupConversationProgress conversation={gc} summary={summaries[gc.id]} />
                  </div>
                </Link>
                <button
                  onClick={() => handleDelete(gc.id)}
                  aria-label={`删除群聊 ${gc.title}`}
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
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
                </svg>
              </div>
              <h3 className="text-lg font-semibold text-gray-700 dark:text-gray-300 mb-2">
                还没有群聊
              </h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                选择群聊模式或剧情模式，创建你的群聊
              </p>
              <button
                onClick={() => setShowCreate(true)}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
              >
                创建群聊
              </button>
            </div>
          )
        )}
      </div>
    </div>
  );
}

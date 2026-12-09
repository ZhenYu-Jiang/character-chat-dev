"use client";

import { createId } from "@/lib/ids";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { v4 as uuid } from "uuid";
import { useDeletion } from "@/components/deletion-provider";
import { db, withDataTransaction } from "@/lib/data-store";
import type { World, Role, GroupConversation } from "@/lib/types";
import { createWorldStory, loadGroupConversationSummaries, type GroupConversationSummary } from "@/lib/group-conversations";
import GroupConversationProgress from "@/components/group-conversation-progress";
import RoleCard from "@/components/role-card";
import RoleForm from "@/components/role-form";
import WorldForm from "@/components/world-form";
import ImportDialog from "@/components/import-export/import-dialog";
import ExportDialog from "@/components/import-export/export-dialog";
import CollapsibleText from "@/components/collapsible-text";
import OptimizeButton from "@/components/optimize-button";
import { WorldCoverIcon } from "@/components/icons";
import {
  Plus,
  ArrowLeft,
  BookOpen,
  Upload,
  Download,
  Pencil,
} from "lucide-react";

export default function WorldDetailPage() {
  const requestDeletion = useDeletion();
  const params = useParams();
  const router = useRouter();
  const worldId = params.worldId as string;

  const [world, setWorld] = useState<World | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [showCreateRole, setShowCreateRole] = useState(false);
  const [editingWorld, setEditingWorld] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [stories, setStories] = useState<GroupConversation[]>([]);
  const [storySummaries, setStorySummaries] = useState<Record<string, GroupConversationSummary>>({});
  const [creatingStory, setCreatingStory] = useState(false);
  const [storyError, setStoryError] = useState("");
  const creatingStoryRef = useRef(false);

  const load = useCallback(async () => {
    const w = await db.worlds.get(worldId);
    if (!w) {
      router.push("/");
      return;
    }
    const r = await db.roles.where("worldId").equals(worldId).reverse().toArray();
    setRoles(r);
    const existing = (await db.groupConversations.where("worldId").equals(worldId).toArray())
      .filter((conversation) => conversation.mode === "story")
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    setStorySummaries(await loadGroupConversationSummaries(existing.map((conversation) => conversation.id)));
    setStories(existing);
    setWorld(w);
  }, [worldId, router]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCreateRole(data: {
    initialState?: Role["initialState"];
    name: string;
    avatar: string;
    systemPrompt: string;
    description: string;
    tags: string[];
  }) {
    const role: Role = {
      id: createId(),
      worldId,
      ...data,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    await withDataTransaction("rw", async tx => {
      if (!await tx.worlds.get(worldId)) throw new Error("世界观已删除，请返回世界观列表");
      await tx.roles.add(role);
    });
    setShowCreateRole(false);
    await load();
  }

  function handleDeleteRole(id: string) {
    requestDeletion({ kind: "role", id, label: roles.find((role) => role.id === id)?.name || "角色" }, load);
  }

  async function handleUpdateWorld(data: { name: string; description: string; coverEmoji: string }) {
    if (!world) return;
    const updated = { ...world, ...data, updatedAt: new Date() };
    await withDataTransaction("rw", async tx => {
      const current = await tx.worlds.get(worldId);
      if (!current || +new Date(current.updatedAt) !== +new Date(world.updatedAt)) throw new Error("世界观已更新或删除，请重新打开再编辑");
      await tx.worlds.update(worldId, { ...data, updatedAt: updated.updatedAt });
    });
    setWorld(updated);
    setEditingWorld(false);
  }

  async function handleStartStory() {
    if (creatingStoryRef.current) return;
    creatingStoryRef.current = true;
    setCreatingStory(true);
    setStoryError("");
    try {
      const conversation = await createWorldStory(worldId, uuid());
      router.push(`/group-chat/${conversation.id}`);
      // Keep the guard until navigation completes, including delayed double clicks.
    } catch (err) {
      setStoryError(err instanceof Error ? err.message : "创建失败，请重试");
      creatingStoryRef.current = false;
      setCreatingStory(false);
    }
  }

  if (!world) {
    return (
      <div className="flex-1 flex items-center justify-center text-gray-400">加载中...</div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-5xl mx-auto px-6 py-8">
        <div className="mb-6">
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 mb-4"
          >
            <ArrowLeft size={14} />
            返回
          </Link>

          {editingWorld ? (
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 shadow-sm">
              <WorldForm initial={world} onSave={handleUpdateWorld} onCancel={() => setEditingWorld(false)} />
            </div>
          ) : (
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <WorldCoverIcon iconId={world.coverEmoji} size={36} />
                <div className="flex-1 min-w-0">
                  <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{world.name}</h1>
                  {world.description && (
                    <div className="mt-1">
                      <div className="flex items-center gap-2 mb-1">
                        <OptimizeButton
                          type="world"
                          currentText={world.description}
                          field="description"
                          onOptimized={async (newText) => {
                            const updated = await withDataTransaction("rw", async tx => {
                              const current = await tx.worlds.get(worldId);
                              if (!current || current.description !== world.description) throw new Error("资料已修改或删除，请刷新后重试");
                              const next = { ...current, description: newText, updatedAt: new Date() };
                              await tx.worlds.put(next);
                              return next;
                            });
                            setWorld(updated);
                          }}
                        />
                      </div>
                      <CollapsibleText content={world.description} maxLines={3} />
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setEditingWorld(true)}
                  className="p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg"
                  title="编辑世界观"
                >
                  <Pencil size={16} />
                </button>
                <Link
                  href={`/worlds/${worldId}/lorebook`}
                  className="flex items-center gap-1.5 px-3 py-2 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
                >
                  <BookOpen size={14} />
                  世界书
                </Link>
                <button
                  onClick={() => setShowImport(true)}
                  className="p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg"
                  title="导入角色"
                >
                  <Upload size={16} />
                </button>
                <button
                  onClick={() => setShowExport(true)}
                  className="p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg"
                  title="导出"
                >
                  <Download size={16} />
                </button>
                {stories.length > 0 && <a
                  href="#world-stories"
                  className="px-3 py-2 text-sm rounded-lg bg-purple-600 text-white hover:bg-purple-700"
                >继续已有剧情（{stories.length}）</a>}
                <button
                  onClick={handleStartStory}
                  disabled={creatingStory || roles.length < 2}
                  title={roles.length < 2 ? "需要至少 2 个角色" : "创建一条独立的新剧情"}
                  className="flex items-center gap-1.5 px-3 py-2 text-sm text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-900/20 rounded-lg transition-colors disabled:opacity-50"
                >
                  <Plus size={14} />
                  {creatingStory ? "正在创建…" : "新建剧情"}
                </button>
              </div>
            </div>
          )}
        </div>

        {storyError && <p role="alert" className="text-sm text-red-600 dark:text-red-400 mb-4">{storyError}</p>}
        <section id="world-stories" aria-label="已有剧情" className="mb-8 scroll-mt-4">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">已有剧情 ({stories.length})</h2>
          <p className="mt-1 mb-3 text-sm text-gray-500 dark:text-gray-400">
            {stories.length ? "选择一条记录继续。点击“新建剧情”会创建独立开局。" : "还没有多人剧情。点击“新建剧情”开始。"}
          </p>
          <div className="space-y-2">
            {stories.map((conversation) => <Link
              key={conversation.id}
              href={`/group-chat/${conversation.id}`}
              className="block min-w-0 p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-purple-400 dark:hover:border-purple-600"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium text-sm truncate text-gray-900 dark:text-gray-100">{conversation.title}</span>
                <span className="shrink-0 text-sm text-purple-600 dark:text-purple-400">继续</span>
              </div>
              <GroupConversationProgress conversation={conversation} summary={storySummaries[conversation.id]} />
            </Link>)}
          </div>
        </section>

        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
            角色 ({roles.length})
          </h2>
          <button
            onClick={() => setShowCreateRole(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Plus size={14} />
            新建角色
          </button>
        </div>

        {showCreateRole && (
          <div className="mb-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 shadow-sm">
            <h3 className="text-lg font-semibold mb-4 text-gray-900 dark:text-gray-100">创建角色</h3>
            <RoleForm onSave={handleCreateRole} onCancel={() => setShowCreateRole(false)} />
          </div>
        )}

        {roles.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {roles.map((role) => (
              <RoleCard key={role.id} role={role} worldId={worldId} onDelete={handleDeleteRole} />
            ))}
          </div>
        ) : (
          !showCreateRole && (
            <div className="text-center py-16">
              <div className="mb-3 flex justify-center">
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-gray-300 dark:text-gray-600">
                  <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>
                </svg>
              </div>
              <h3 className="text-lg font-semibold text-gray-700 dark:text-gray-300 mb-2">
                还没有角色
              </h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                在这个世界观下创建你的第一个角色
              </p>
              <button
                onClick={() => setShowCreateRole(true)}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm"
              >
                创建角色
              </button>
            </div>
          )
        )}
      </div>

      {showImport && (
        <ImportDialog worldId={worldId} onImported={load} onClose={() => setShowImport(false)} />
      )}
      {showExport && <ExportDialog worldId={worldId} onClose={() => setShowExport(false)} />}
    </div>
  );
}

"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useDeletion } from "@/components/deletion-provider";
import { db, withDataTransaction } from "@/lib/data-store";
import type { Role, Conversation, Scenario } from "@/lib/types";
import RoleForm from "@/components/role-form";
import { characterFields, seedStoryState } from "@/lib/story-state";
import { parseStoryResponse } from "@/lib/story-parser";
import { resolveStoryReply } from "@/lib/story-reply";
import ScenarioForm from "@/components/scenario-form";
import MemoryViewer from "@/components/memory-viewer";
import { RoleAvatar } from "@/components/icons";
import CollapsibleText from "@/components/collapsible-text";
import OptimizeButton from "@/components/optimize-button";
import { v4 as uuid } from "uuid";
import {
  ArrowLeft,
  MessageSquare,
  Pencil,
  Trash2,
  Play,
  Plus,
} from "lucide-react";

export default function RoleDetailPage() {
  const requestDeletion = useDeletion();
  const params = useParams();
  const router = useRouter();
  const worldId = params.worldId as string;
  const roleId = params.roleId as string;

  const [role, setRole] = useState<Role | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [editing, setEditing] = useState(false);
  const [showScenarioForm, setShowScenarioForm] = useState(false);
  const [editingScenario, setEditingScenario] = useState<Scenario | null>(null);

  const starting = useRef(false);
  const [opening, setOpening] = useState(false);
  const [startError, setStartError] = useState("");

  const load = useCallback(async () => {
    const r = await db.roles.get(roleId);
    if (!r || r.worldId !== worldId) {
      router.push(`/worlds/${worldId}`);
      return;
    }
    setRole(r);
    const convs = await db.conversations
      .where("roleId")
      .equals(roleId)
      .sortBy("updatedAt");
    setConversations(convs.reverse());
    const scs = await db.scenarios.where("roleId").equals(roleId).toArray();
    setScenarios(scs);
  }, [roleId, worldId, router]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const target = scenarios.find(item => location.hash === "#scenario-" + encodeURIComponent(item.id));
    if (target) document.getElementById("scenario-" + target.id)?.scrollIntoView({ block: "center" });
  }, [scenarios]);

  async function handleUpdate(data: {
    initialState?: Role["initialState"];
    name: string;
    avatar: string;
    systemPrompt: string;
    description: string;
    tags: string[];
  }) {
    if (!role) return;
    const updated = { ...role, ...data, updatedAt: new Date() };
    await withDataTransaction("rw", async tx => {
      const current = await tx.roles.get(roleId);
      if (!current || current.worldId !== worldId || +new Date(current.updatedAt) !== +new Date(role.updatedAt)) {
        throw new Error("角色已更新或删除，请重新打开角色再编辑");
      }
      await tx.roles.update(roleId, { ...data, updatedAt: updated.updatedAt });
    });
    setRole(updated);
    setEditing(false);
  }

  async function handleSaveScenario(data: {
    name: string;
    description: string;
    firstMessage: string;
    scenarioContext: string;
  }) {
    const scenario: Scenario = {
      id: editingScenario?.id || uuid(),
      worldId,
      roleId,
      ...data,
      createdAt: editingScenario?.createdAt || new Date(),
      updatedAt: new Date(),
    };
    await withDataTransaction("rw", async tx => {
      const parent = await tx.roles.get(roleId);
      if (!parent || parent.worldId !== worldId || !await tx.worlds.get(worldId)) throw new Error("所属角色或世界观已删除");
      if (editingScenario) {
        const current = await tx.scenarios.get(scenario.id);
        if (!current || current.roleId !== roleId || +new Date(current.updatedAt) !== +new Date(editingScenario.updatedAt)) {
          throw new Error("场景已更新或删除，请重新打开场景再编辑");
        }
        await tx.scenarios.put(scenario);
      } else await tx.scenarios.add(scenario);
    });
    setShowScenarioForm(false);
    setEditingScenario(null);
    await load();
  }

  function handleDeleteScenario(id: string) {
    requestDeletion({ kind: "scenario", id, label: scenarios.find((scenario) => scenario.id === id)?.name || "场景" }, async () => {
      if (editingScenario?.id === id) { setEditingScenario(null); setShowScenarioForm(false); }
      await load();
    });
  }

  function startEditScenario(sc: Scenario) {
    setEditingScenario(sc);
    setShowScenarioForm(true);
  }

  async function startNewChat(scenarioId?: string) {
    if (starting.current) return;
    starting.current = true;
    setOpening(true);
    setStartError("");
    try {
      const convId = uuid();
      await withDataTransaction("rw", async tx => {
        const current = await tx.roles.get(roleId);
        const world = await tx.worlds.get(worldId);
        if (!current || !world || current.worldId !== worldId) throw new Error("所属角色或世界观已删除");
        const scenario = scenarioId ? await tx.scenarios.get(scenarioId) : undefined;
        if (scenarioId && (!scenario || scenario.roleId !== roleId || scenario.worldId !== worldId)) throw new Error("场景已变化，请重新选择");
        const now = new Date();
        await tx.conversations.add({ id: convId, roleId, worldId, scenarioId: scenarioId || null,
          title: scenario?.name || `${current.name} - ${now.toLocaleString("zh-CN")}`, branchOf: null, createdAt: now, updatedAt: now });
        if (scenario?.firstMessage) {
          const opening = parseStoryResponse(scenario.firstMessage).format === "v1"
            ? resolveStoryReply(scenario.firstMessage, seedStoryState(world, [current]), "story") : undefined;
          await tx.messages.add({ id: uuid(), conversationId: convId, role: "assistant", content: scenario.firstMessage,
            ...(opening ? { storyState: opening.state, storyWarning: opening.warning, inputMode: "story" as const } : {}), timestamp: now });
        }
      });
      router.push(`/worlds/${worldId}/roles/${roleId}/chat/${convId}`);
    } catch (err) {
      starting.current = false;
      setOpening(false);
      setStartError(err instanceof Error ? err.message : "创建对话失败，请重试");
    }
  }

  function deleteConversation(id: string) {
    requestDeletion({ kind: "conversation", id, label: conversations.find((conversation) => conversation.id === id)?.title || "对话" }, load);
  }

  if (!role) {
    return (
      <div className="flex-1 flex items-center justify-center text-gray-400">加载中...</div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-5xl mx-auto px-6 py-8">
        <Link
          href={`/worlds/${worldId}`}
          className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 mb-4"
        >
          <ArrowLeft size={14} />
          返回世界观
        </Link>

        {startError && <p role="alert" className="mb-3 text-sm text-red-600">{startError}</p>}
        {editing ? (
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 shadow-sm mb-6">
            <RoleForm initial={role} onSave={handleUpdate} onCancel={() => setEditing(false)} />
          </div>
        ) : (
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-6 shadow-sm mb-6">
            <div className="flex items-start justify-between mb-4">
              <div className="flex items-center gap-4">
                <RoleAvatar color={role.avatar || "#6b7280"} name={role.name} size={48} />
                <div>
                  <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                    {role.name}
                  </h1>
                  {role.description && (
                    <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                      {role.description}
                    </p>
                  )}
                  {role.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {role.tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 text-xs bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded-full"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setEditing(true)}
                  className="p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg"
                  title="编辑角色"
                >
                  <Pencil size={16} />
                </button>
                <button
                  disabled={opening} onClick={() => startNewChat()}
                  className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
                >
                  <MessageSquare size={14} />
                  开始对话
                </button>
              </div>
            </div>

            <div className="bg-gray-50 dark:bg-gray-800/50 rounded-lg p-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  人物长期资料
                </h3>
                <OptimizeButton
                  type="role"
                  currentText={role.systemPrompt}
                  field="systemPrompt"
                  onOptimized={async (newText) => {
                    const updated = await withDataTransaction("rw", async tx => {
                      const current = await tx.roles.get(roleId);
                      if (!current || current.systemPrompt !== role.systemPrompt) throw new Error("资料已修改或删除，请刷新后重试");
                      const next = { ...current, systemPrompt: newText, updatedAt: new Date() };
                      await tx.roles.put(next);
                      return next;
                    });
                    setRole(updated);
                  }}
                />
              </div>
              <CollapsibleText content={role.systemPrompt} maxLines={6} />
            </div>

            {role.initialState && Object.values(role.initialState).some(Boolean) && <details className="mt-4 rounded-lg bg-gray-50 dark:bg-gray-800/50 p-4">
              <summary className="cursor-pointer text-sm font-medium text-gray-600 dark:text-gray-300">开局状态 · 仅用于新剧情</summary>
              <dl className="mt-2 grid gap-2 text-sm">{Object.entries(role.initialState).filter(([, value]) => value).map(([key, value]) => <div key={key}><dt className="text-gray-500">{characterFields[key as keyof typeof characterFields]}</dt><dd className="whitespace-pre-wrap">{value}</dd></div>)}</dl>
            </details>}

            <div className="mt-4 bg-gray-50 dark:bg-gray-800/50 rounded-lg p-4">
              <MemoryViewer roleId={roleId} />
            </div>
          </div>
        )}

        {showScenarioForm && (
          <div className="mb-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 shadow-sm">
            <h3 className="text-lg font-semibold mb-4 text-gray-900 dark:text-gray-100">
              {editingScenario ? "编辑场景" : "创建场景"}
            </h3>
            <ScenarioForm
              key={editingScenario?.id || "new"}
              initial={editingScenario || undefined}
              onSave={handleSaveScenario}
              onCancel={() => {
                setShowScenarioForm(false);
                setEditingScenario(null);
              }}
            />
          </div>
        )}

        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
            场景预设 ({scenarios.length})
          </h2>
          <button
            onClick={() => {
              setEditingScenario(null);
              setShowScenarioForm(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
          >
            <Plus size={14} />
            新建场景
          </button>
        </div>

        {scenarios.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-8">
            {scenarios.map((sc) => (
              <div
                key={sc.id} id={"scenario-" + sc.id}
                className="group relative text-left p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
              >
                <button
                  disabled={opening} onClick={() => startNewChat(sc.id)}
                  className="w-full pr-16 text-left"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Play size={14} className="text-blue-500" />
                    <span className="font-medium text-sm text-gray-900 dark:text-gray-100">
                      {sc.name}
                    </span>
                  </div>
                  {sc.description && (
                    <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2 mb-1">
                      {sc.description}
                    </p>
                  )}
                  {sc.firstMessage && (
                    <p className="text-xs text-gray-400 dark:text-gray-500 italic line-clamp-1">
                      &ldquo;{sc.firstMessage}&rdquo;
                    </p>
                  )}
                </button>
                <div className="absolute top-3 right-3 flex gap-1">
                  <button
                    aria-label={`编辑场景 ${sc.name}`}
                    onClick={() => startEditScenario(sc)}
                    className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg text-gray-500"
                  >
                    <Pencil size={12} />
                  </button>
                  <button
                    onClick={() => handleDeleteScenario(sc.id)}
                    aria-label={`删除场景 ${sc.name}`}
                    className="p-1.5 hover:bg-red-100 dark:hover:bg-red-900/30 rounded-lg text-red-500"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          !showScenarioForm && (
            <div className="text-center py-8 text-gray-400 mb-6 border border-dashed border-gray-300 dark:border-gray-700 rounded-xl">
              <p className="text-sm">还没有场景预设，创建场景来定义不同的对话开端</p>
            </div>
          )
        )}

        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
            对话历史 ({conversations.length})
          </h2>
        </div>

        {conversations.length > 0 ? (
          <div className="space-y-2">
            {conversations.map((conv) => (
              <div
                key={conv.id}
                className="group flex items-center justify-between p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
              >
                <Link
                  href={`/worlds/${worldId}/roles/${roleId}/chat/${conv.id}`}
                  className="flex-1 min-w-0"
                >
                  <div className="font-medium text-sm text-gray-900 dark:text-gray-100 truncate">
                    {conv.title}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-gray-400 mt-0.5">
                    <span>{new Date(conv.updatedAt).toLocaleString("zh-CN")}</span>
                    {conv.branchOf && (
                      <span className="px-1.5 py-0.5 bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 rounded">
                        分支
                      </span>
                    )}
                    {conv.scenarioId && (
                      <span className="px-1.5 py-0.5 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded">
                        场景
                      </span>
                    )}
                  </div>
                </Link>
                <button
                  onClick={() => deleteConversation(conv.id)}
                  aria-label={`删除对话 ${conv.title}`}
                  className="p-2 hover:bg-red-100 dark:hover:bg-red-900/30 rounded-lg text-red-500 transition-opacity"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-12 text-gray-400">
            <p>还没有对话，点击「开始对话」开始</p>
          </div>
        )}
      </div>
    </div>
  );
}

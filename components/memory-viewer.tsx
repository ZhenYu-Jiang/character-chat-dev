"use client";

import { useEffect, useState, useCallback } from "react";
import { db } from "@/lib/data-store";
import { useDeletion } from "@/components/deletion-provider";
import { getMemories } from "@/lib/memory";
import type { RoleMemory } from "@/lib/types";
import { Trash2, Brain, AlertTriangle, Heart, Star, BookOpen, Calendar } from "lucide-react";

interface Props {
  roleId: string;
}

const typeIcons: Record<RoleMemory["type"], React.ReactNode> = {
  fact: <BookOpen size={12} />,
  event: <Calendar size={12} />,
  relationship: <Heart size={12} />,
  preference: <Star size={12} />,
  summary: <Brain size={12} />,
};

const typeLabels: Record<RoleMemory["type"], string> = {
  fact: "事实",
  event: "事件",
  relationship: "关系",
  preference: "偏好",
  summary: "摘要",
};

const typeColors: Record<RoleMemory["type"], string> = {
  fact: "bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400",
  event: "bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400",
  relationship: "bg-pink-100 dark:bg-pink-900/30 text-pink-600 dark:text-pink-400",
  preference: "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-600 dark:text-yellow-400",
  summary: "bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400",
};

export default function MemoryViewer({ roleId }: Props) {
  const requestDeletion = useDeletion();
  const [memories, setMemories] = useState<RoleMemory[]>([]);
  const [conversationNames, setConversationNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const m = await getMemories(roleId);
    setMemories(m);
    const conversations = await db.conversations.where("roleId").equals(roleId).toArray();
    setConversationNames(Object.fromEntries(conversations.map((c) => [c.id, c.title])));
    setLoading(false);
  }, [roleId]);

  useEffect(() => {
    load();
  }, [load]);

  function handleDelete(id: string) {
    requestDeletion({ kind: "memory", id, label: "这条记忆" }, load);
  }

  function handleClearAll() {
    requestDeletion({ kind: "roleMemories", id: roleId, label: "该角色的全部记忆" }, load);
  }

  if (loading) {
    return <div className="text-sm text-gray-400 py-4 text-center">加载记忆中...</div>;
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Brain size={16} className="text-purple-500" />
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
            记忆 ({memories.length})
          </span>
        </div>
        {memories.length > 0 && (
          <button
            onClick={handleClearAll}
            className="text-xs text-red-500 hover:text-red-600 flex items-center gap-1"
          >
            <AlertTriangle size={10} />
            清除全部
          </button>
        )}
      </div>

      {memories.length === 0 ? (
        <div className="text-center py-6 text-gray-400 text-sm border border-dashed border-gray-300 dark:border-gray-700 rounded-lg">
          <Brain size={24} className="mx-auto mb-2 opacity-50" />
          <p>还没有记忆</p>
          <p className="text-xs mt-1">对话过程中会自动积累记忆</p>
        </div>
      ) : (
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {memories.map((memory) => (
            <div
              key={memory.id}
              className="group flex items-start gap-2 p-2.5 bg-gray-50 dark:bg-gray-800/50 rounded-lg"
            >
              <span
                className={`shrink-0 px-1.5 py-0.5 rounded text-xs flex items-center gap-1 ${typeColors[memory.type]}`}
              >
                {typeIcons[memory.type]}
                {typeLabels[memory.type]}
              </span>
              <span className="flex-1 text-sm text-gray-700 dark:text-gray-300 min-w-0">
                <span className="block text-xs text-gray-400 mb-1">{conversationNames[memory.conversationId] || "历史剧情"}</span>
                {memory.content}
              </span>
              <div className="flex items-center gap-1 shrink-0 transition-opacity">
                <span className="text-xs text-gray-400">
                  {"★".repeat(memory.importance)}
                </span>
                <button
                  onClick={() => handleDelete(memory.id)}
                  aria-label="删除这条记忆"
                  className="p-1 hover:bg-red-100 dark:hover:bg-red-900/30 rounded text-red-400"
                >
                  <Trash2 size={10} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

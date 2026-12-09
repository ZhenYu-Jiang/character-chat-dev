"use client";

import { createId } from "@/lib/ids";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useDeletion } from "@/components/deletion-provider";
import { db } from "@/lib/data-store";
import type { World } from "@/lib/types";
import WorldCard from "@/components/world-card";
import WorldForm from "@/components/world-form";
import QuickCreate from "@/components/quick-create";
import ImportDialog from "@/components/import-export/import-dialog";
import ExportDialog from "@/components/import-export/export-dialog";
import { Plus, Upload, Download, Zap } from "lucide-react";

export default function HomePage() {
  const router = useRouter();
  const requestDeletion = useDeletion();
  const [worlds, setWorlds] = useState<World[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showExport, setShowExport] = useState(false);

  useEffect(() => {
    loadWorlds();
  }, []);

  async function loadWorlds() {
    const all = await db.worlds.orderBy("updatedAt").reverse().toArray();
    setWorlds(all);
  }

  async function handleCreate(data: { name: string; description: string; coverEmoji: string }) {
    const world: World = {
      id: createId(),
      ...data,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    await db.worlds.put(world);
    setShowCreate(false);
    await loadWorlds();
  }

  function handleDelete(id: string) {
    requestDeletion({ kind: "world", id, label: worlds.find((world) => world.id === id)?.name || "世界观" }, loadWorlds);
  }

  function handleQuickCreated(conversationId: string, worldId: string, roleId: string) {
    router.push(`/worlds/${worldId}/roles/${roleId}/chat/${conversationId}`);
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-5xl mx-auto px-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">我的世界观</h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              创建世界观，在其中定义角色，开始对话
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShowImport(true)}
              className="p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
              title="导入"
            >
              <Upload size={18} />
            </button>
            <button
              onClick={() => setShowExport(true)}
              className="p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
              title="导出全部"
            >
              <Download size={18} />
            </button>
            <button
              onClick={() => setShowQuickCreate(true)}
              className="flex items-center gap-2 px-4 py-2 bg-amber-500 text-white rounded-lg hover:bg-amber-600 transition-colors text-sm"
            >
              <Zap size={16} />
              快速创建
            </button>
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm"
            >
              <Plus size={16} />
              新建世界观
            </button>
          </div>
        </div>

        {showQuickCreate && (
          <div className="mb-6">
            <QuickCreate worlds={worlds}
              onCreated={handleQuickCreated}
              onCancel={() => setShowQuickCreate(false)}
            />
          </div>
        )}

        {showCreate && (
          <div className="mb-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 shadow-sm">
            <h2 className="text-lg font-semibold mb-4 text-gray-900 dark:text-gray-100">创建世界观</h2>
            <WorldForm onSave={handleCreate} onCancel={() => setShowCreate(false)} />
          </div>
        )}

        {worlds.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {worlds.map((world) => (
              <WorldCard key={world.id} world={world} onDelete={handleDelete} />
            ))}
          </div>
        ) : (
          !showCreate && !showQuickCreate && (
            <div className="text-center py-20">
              <div className="mb-4 flex justify-center">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-gray-300 dark:text-gray-600">
                  <circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>
                </svg>
              </div>
              <h2 className="text-xl font-semibold text-gray-700 dark:text-gray-300 mb-2">
                还没有世界观
              </h2>
              <p className="text-gray-500 dark:text-gray-400 mb-6">
                创建你的第一个世界观，或使用快速创建直接开始对话
              </p>
              <div className="flex items-center justify-center gap-3">
                <button
                  onClick={() => setShowQuickCreate(true)}
                  className="px-6 py-2.5 bg-amber-500 text-white rounded-lg hover:bg-amber-600 transition-colors flex items-center gap-2"
                >
                  <Zap size={16} />
                  快速创建
                </button>
                <button
                  onClick={() => setShowCreate(true)}
                  className="px-6 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  创建世界观
                </button>
              </div>
            </div>
          )
        )}
      </div>

      {showImport && (
        <ImportDialog onImported={loadWorlds} onClose={() => setShowImport(false)} />
      )}
      {showExport && <ExportDialog onClose={() => setShowExport(false)} />}
    </div>
  );
}

"use client";

import { useRef, useState } from "react";
import { parseCharacterCardJson, parseCharacterCardPng, cardToRole, cardToScenario } from "@/lib/character-card-parser";
import type { ExportData, CharacterCard } from "@/lib/types";
import { normalizeBackup } from "@/lib/backup";
import { importBackups } from "@/lib/data-service";
import { v4 as uuid } from "uuid";

interface Props {
  worldId?: string;
  onImported: () => void | Promise<void>;
  onClose: () => void;
}

export default function ImportDialog({ worldId, onImported, onClose }: Props) {
  const busy = useRef(false);
  const [importing, setImporting] = useState(false);
  const [preview, setPreview] = useState<{ name: string; type: string }[]>([]);

  const [error, setError] = useState("");

  async function handleFiles(files: FileList | null) {
    if (!files?.length || busy.current) return;
    const selected = Array.from(files);
    busy.current = true;
    setImporting(true);
    setError("");
    setPreview([]);
    const results: { name: string; type: string }[] = [];
    const backups: ExportData[] = [];
    function addCard(card: CharacterCard | null) {
      if (!card?.name.trim()) throw new Error("文件中没有有效的角色卡");
      const targetWorldId = worldId || uuid();
      const roleId = uuid();
      const now = new Date();
      const scenario = cardToScenario(card, targetWorldId, roleId);
      backups.push({
        version: "1.0", exportedAt: now.toISOString(),
        worlds: worldId ? [] : [{ id: targetWorldId, name: card.name + " 的世界", description: card.scenario || "", coverEmoji: "globe", createdAt: now, updatedAt: now }],
        roles: [{ ...cardToRole(card, targetWorldId), id: roleId, createdAt: now, updatedAt: now }],
        scenarios: scenario ? [{ ...scenario, id: uuid(), createdAt: now, updatedAt: now }] : [],
        conversations: [], messages: [], lorebookEntries: [], groupConversations: [], groupMessages: [],
      });
      results.push({ name: card.name, type: "角色卡" });
    }
    try {
      for (const file of selected) {
        if (file.size > 50 * 1024 * 1024) throw new Error(file.name + " 超过 50 MB，请拆分后导入");
        const name = file.name.toLowerCase();
        if (name.endsWith(".json")) {
          const json = JSON.parse(await file.text());
          if (json && typeof json === "object" && "version" in json) {
            backups.push(normalizeBackup(json));
            results.push({ name: file.name, type: "备份数据" });
          } else { addCard(parseCharacterCardJson(json)); }
        } else if (name.endsWith(".png")) {
          addCard(parseCharacterCardPng(await file.arrayBuffer()));
        } else { throw new Error("仅支持 JSON 和 PNG 文件"); }
      }
      await importBackups(backups, worldId);
      setPreview(results);
      try { await onImported(); }
      catch { setError("数据已导入，刷新页面可查看最新资料。"); }
    } catch (err) {
      setError("导入失败，所选文件均未写入：" + (err instanceof Error ? err.message : "未知错误"));
    } finally { busy.current = false; setImporting(false); }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => { if (!importing) onClose(); }}>
      <div
        className="bg-white dark:bg-gray-900 rounded-2xl p-6 w-full max-w-md mx-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-xs text-gray-500 mb-3">备份按 ID 合并，同 ID 数据会被覆盖。所选文件全部验证成功后一起写入。</p>
        <h2 className="text-lg font-semibold mb-4">导入数据</h2>

        <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void handleFiles(e.dataTransfer.files); }} className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-xl p-8 text-center mb-4">
          <input
            type="file"
            accept=".json,.png"
            multiple
            onChange={(e) => { void handleFiles(e.target.files); e.target.value = ""; }}
            className="hidden"
            id="import-file"
            disabled={importing}
          />
          <label
            htmlFor="import-file"
            className="cursor-pointer text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
          >
            {importing ? (
              <span>导入中...</span>
            ) : (
              <>
                <div className="mb-2 flex justify-center">
                  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-gray-400">
                    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
                  </svg>
                </div>
                <p>点击选择文件或拖拽到此处</p>
                <p className="text-xs mt-1">支持 JSON 备份文件和 SillyTavern 角色卡 (PNG/JSON)</p>
              </>
            )}
          </label>
        </div>

        {error && <p role="alert" className="text-sm text-red-600 mb-4">{error}</p>}
        {preview.length > 0 && (
          <div className="mb-4">
            <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">导入成功:</h3>
            <ul className="space-y-1">
              {preview.map((p, i) => (
                <li key={i} className="text-sm text-green-600 dark:text-green-400 flex items-center gap-2">
                  <span>✓</span>
                  <span>{p.name}</span>
                  <span className="text-xs text-gray-400">({p.type})</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex justify-end">
          <button
            onClick={onClose}
            disabled={importing}
            className="px-4 py-2 text-sm bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { exportBackup } from "@/lib/data-service";

interface Props {
  worldId?: string;
  onClose: () => void;
}

export default function ExportDialog({ worldId, onClose }: Props) {
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    setError("");
    try {
      const data = await exportBackup(worldId);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `character-chat-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onClose();
    } catch (err) { setError("导出失败：" + (err instanceof Error ? err.message : "未知错误")); }
    finally { setExporting(false); }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => { if (!exporting) onClose(); }}>
      <div
        className="bg-white dark:bg-gray-900 rounded-2xl p-6 w-full max-w-md mx-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold mb-4">导出数据</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
          {worldId ? "将导出当前世界观下的所有角色、对话和世界书数据。" : "将导出全部创作数据（不含 API Key 和应用设置）。"}
        </p>
        {error && <p role="alert" className="text-sm text-red-600 mb-3">{error}</p>}
        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
          >
            取消
          </button>
          <button
            onClick={handleExport}
            disabled={exporting}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            {exporting ? "导出中..." : "导出 JSON"}
          </button>
        </div>
      </div>
    </div>
  );
}

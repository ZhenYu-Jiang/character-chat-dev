"use client";

import Link from "next/link";
import AccountSettings from "@/components/settings/account-settings";
import { useDeletion } from "@/components/deletion-provider";
import UsageSummary from "@/components/chat/usage-summary";
import ApiSettings from "@/components/settings/api-settings";
import ThemeToggle from "@/components/settings/theme-toggle";
import ExportDialog from "@/components/import-export/export-dialog";
import ImportDialog from "@/components/import-export/import-dialog";
import { useState } from "react";
import { Download, Upload } from "lucide-react";

export default function SettingsPage() {
  const requestDeletion = useDeletion();
  const [showExport, setShowExport] = useState(false);
  const [showImport, setShowImport] = useState(false);

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-2xl mx-auto px-6 py-8">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-6">设置</h1>

        <div className="space-y-8">
          <AccountSettings />
          <section className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
              API 配置
            </h2>
            <ApiSettings />
            <UsageSummary account />
          </section>

          <section className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
              主题
            </h2>
            <ThemeToggle />
          </section>

          <section className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
              数据管理
            </h2>
            <Link href="/data" className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:underline dark:text-blue-400">打开数据管理，查看与整理全部资料 →</Link>
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => setShowImport(true)}
                className="flex items-center gap-2 px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors text-gray-700 dark:text-gray-300"
              >
                <Upload size={14} />
                导入数据
              </button>
              <button
                onClick={() => setShowExport(true)}
                className="flex items-center gap-2 px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors text-gray-700 dark:text-gray-300"
              >
                <Download size={14} />
                导出全部数据
              </button>
            </div>
            <div className="mt-5 border-t border-gray-200 pt-4 dark:border-gray-700">
              <p className="mb-3 text-sm text-gray-500 dark:text-gray-400">检查以前删除后留下的孤立消息、记忆、章节及失效关联。先查看结果，再决定是否清理。</p>
              <button onClick={() => requestDeletion({ kind: "orphans", id: "", label: "残留数据" })} className="rounded-lg border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-800">检查残留数据</button>
            </div>
          </section>
        </div>
      </div>

      {showExport && <ExportDialog onClose={() => setShowExport(false)} />}
      {showImport && <ImportDialog onImported={() => {}} onClose={() => setShowImport(false)} />}
    </div>
  );
}

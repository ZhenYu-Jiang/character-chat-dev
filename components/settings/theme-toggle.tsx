"use client";

import { useRef, useState } from "react";
import { saveSettings } from "@/lib/settings-service";
import { useAppStore } from "@/lib/store";
import { Moon, Sun, Monitor } from "lucide-react";

export default function ThemeToggle() {
  const { settings, setSettings } = useAppStore();
  const theme = settings?.theme ?? "system";
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const savingRef = useRef(false);

  async function handleToggle(t: "light" | "dark" | "system") {
    if (!settings || savingRef.current) return;
    savingRef.current = true; setSaving(true); setError("");
    try { setSettings(await saveSettings({ theme: t })); }
    catch (err) { setError("主题保存失败：" + (err instanceof Error ? err.message : "请重试")); }
    finally { savingRef.current = false; setSaving(false); }
  }

  const reading = settings?.reading ?? { size: 17, spacing: 1.95, width: 56 };
  async function updateReading(key: keyof typeof reading, value: number) {
    if (!settings || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError("");
    try { setSettings(await saveSettings({ reading: { ...reading, [key]: value } })); }
    catch { setError("阅读设置保存失败，请重试"); }
    finally { savingRef.current = false; setSaving(false); }
  }
  const themes = [
    { key: "light" as const, icon: Sun, label: "浅色" },
    { key: "dark" as const, icon: Moon, label: "深色" },
    { key: "system" as const, icon: Monitor, label: "跟随系统" },
  ];

  return (
    <div>
    <div role="group" aria-label="主题选择" className="flex items-center gap-1 bg-gray-100 dark:bg-gray-800 rounded-lg p-1">
      {themes.map(({ key, icon: Icon, label }) => (
        <button
          key={key}
          type="button"
          onClick={() => handleToggle(key)}
          title={label}
          aria-label={label}
          aria-pressed={theme === key}
          disabled={!settings || saving}
          className={`p-2 rounded-md transition-colors ${
            theme === key
              ? "bg-white dark:bg-gray-700 shadow-sm text-gray-900 dark:text-gray-100"
              : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
          }`}
        >
          <Icon size={16} />
        </button>
      ))}
    </div>
    <div className="mt-4 flex flex-wrap gap-4 text-sm">
      {([["size", "正文字号", [15, 16, 17, 18, 20, 22, 24]], ["spacing", "行距", [1.5, 1.75, 1.95, 2.25]], ["width", "正文宽度", [38, 46, 56, 68, 80]]] as const).map(([key, label, values]) =>
        <label key={key}>{label} <select className="rounded border bg-white p-1.5 dark:bg-gray-800" disabled={saving}
          value={reading[key]} onChange={e => updateReading(key, Number(e.target.value))}>
          {values.map(value => <option key={value} value={value}>{value}{key === "size" ? " px" : key === "width" ? " rem" : " 倍"}</option>)}
        </select></label>)}
    </div>
    {error && <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}

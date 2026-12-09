"use client";

import { useEffect, useState, useCallback } from "react";
import { db } from "@/lib/data-store";
import { useAppStore } from "@/lib/store";
import type { Settings } from "@/lib/types";

export default function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { settings, setSettings } = useAppStore();
  const [error, setError] = useState("");
  const [mounted, setMounted] = useState(false);

  const applyTheme = useCallback((theme: "light" | "dark" | "system") => {
    if (theme === "system") {
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      document.documentElement.classList.toggle("dark", prefersDark);
    } else {
      document.documentElement.classList.toggle("dark", theme === "dark");
    }
  }, []);

  useEffect(() => {
    async function init() {
      const existing = await db.settings.get("main");
      if (existing) {
        setSettings(existing);
        applyTheme(existing.theme);
      } else {
        const defaultSettings: Settings = {
          id: "main",
          apiEndpoint: "https://api.openai.com/v1",
          apiKey: "",
          model: "gpt-4o",
          temperature: 0.7,
          maxTokens: 2048,
          theme: "system",
          contextMessageLimit: 20,
        };
        await db.settings.put(defaultSettings);
        setSettings(defaultSettings);
        applyTheme("system");
      }
      setMounted(true);
    }
    void init().catch((err) => setError("无法读取当前账号数据：" + (err instanceof Error ? err.message : "未知错误")));
  }, [setSettings, applyTheme]);

  useEffect(() => {
    if (!settings) return;
    applyTheme(settings.theme);
    const style = document.documentElement.style;
    style.setProperty("--reading-size", (settings.reading?.size ?? 17) + "px");
    style.setProperty("--reading-spacing", String(settings.reading?.spacing ?? 1.95));
    style.setProperty("--reading-width", (settings.reading?.width ?? 56) + "rem");
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => { if (settings.theme === "system") applyTheme("system"); };
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [settings, applyTheme]);

  if (error) return <div role="alert" className="h-dvh flex flex-col items-center justify-center gap-4 p-6"><p>{error}</p><p>请确认本地服务仍在运行，然后重试。</p><button onClick={() => location.reload()} className="rounded-lg bg-blue-600 px-4 py-2 text-white">重新加载</button></div>;
  if (!mounted) {
    return (
      <div className="h-screen flex items-center justify-center bg-white dark:bg-gray-950">
        <div className="text-gray-400">加载中...</div>
      </div>
    );
  }

  return <>{children}</>;
}

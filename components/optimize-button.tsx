"use client";

import { useRef, useState } from "react";
import { streamChat } from "@/lib/api-client";
import { db } from "@/lib/data-store";
import { Sparkles, Loader2 } from "lucide-react";

interface Props {
  type: "role" | "world";
  currentText: string;
  field: "systemPrompt" | "description";
  onOptimized: (newText: string) => void | Promise<void>;
}

export default function OptimizeButton({ type, currentText, field, onOptimized }: Props) {
  const [loading, setLoading] = useState(false);

  const pending = useRef(false);
  const [error, setError] = useState("");

  async function handleOptimize() {
    if (!currentText.trim() || pending.current) return;
    pending.current = true;
    setLoading(true);
    setError("");

    const prompt =
      type === "role"
        ? field === "systemPrompt"
          ? `你是一个角色设定优化专家。请优化以下角色系统提示词，要求：
1. 保持原意不变
2. 语言更精炼、更有画面感
3. 明确性格特点、说话风格、行为准则
4. 如果内容涉及成人向，保留并增强细节描写能力的暗示
5. 控制在合理的长度，不要过于冗长
6. 直接输出优化后的文本，不要加任何解释

原设定：
${currentText}`
          : `你是一个文案优化专家。请优化以下描述，使其更精炼有吸引力，不超过100字。直接输出优化后的文本。

原描述：
${currentText}`
        : `你是一个世界观设定优化专家。请优化以下世界观描述，使其更精炼有画面感，不超过200字。直接输出优化后的文本。

原描述：
${currentText}`;

    try {
      const settings = await db.settings.get("main");
      if (!settings?.apiKey) throw new Error("请在设置中配置 API Key");
      let result = "";
      await streamChat({
        apiEndpoint: settings.apiEndpoint,
        apiKey: settings.apiKey,
        model: settings.model,
        temperature: 0.7,
        maxTokens: 2048,
        thinkingMode: settings.thinkingMode,
        messages: [
          { role: "system", content: "你是一个写作优化助手。直接输出优化后的文本，不要加任何前缀或解释。" },
          { role: "user", content: prompt },
        ],
        onChunk: (c) => (result = c),
      });

      if (result.trim()) {
        await onOptimized(result.trim());
      }
    } catch (err) {
      setError("优化失败：" + (err instanceof Error ? err.message : "未知错误"));
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }

  return (
    <div className="text-right">
      <button
        onClick={handleOptimize}
        disabled={loading || !currentText.trim()}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-gradient-to-r from-purple-500 to-pink-500 text-white rounded-md hover:from-purple-600 hover:to-pink-600 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm"
        title="用 AI 优化这段设定"
      >
        {loading ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
        {loading ? "优化中..." : "AI 优化"}
      </button>
      {error && <p role="alert" className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

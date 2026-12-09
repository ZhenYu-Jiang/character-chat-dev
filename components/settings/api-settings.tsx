"use client";

import { useState, useEffect, useRef } from "react";
import { apiUrl, isDeepSeekEndpoint, testApiConnection } from "@/lib/api-client";
import { saveSettings } from "@/lib/settings-service";
import { useAppStore } from "@/lib/store";
import type { Settings } from "@/lib/types";
import { Eye, EyeOff, CheckCircle, XCircle, Loader2, ChevronDown } from "lucide-react";

interface Provider {
  name: string;
  color: string;
  endpoint: string;
  models: string[];
  defaultModel: string;
}

const PROVIDERS: Provider[] = [
  {
    name: "OpenAI",
    color: "#10a37f",
    endpoint: "https://api.openai.com/v1",
    models: ["gpt-4o", "gpt-4o-mini", "gpt-4-turbo", "gpt-3.5-turbo"],
    defaultModel: "gpt-4o",
  },
  {
    name: "OpenRouter",
    color: "#6366f1",
    endpoint: "https://openrouter.ai/api/v1",
    models: [
      "anthropic/claude-3.5-sonnet",
      "openai/gpt-4o",
      "google/gemini-flash-1.5",
      "meta-llama/llama-3.1-70b-instruct",
      "mistralai/mixtral-8x7b-instruct",
      "nousresearch/hermes-3-llama-3.1-405b",
      "cognitivecomputations/dolphin-mixtral-8x22b",
    ],
    defaultModel: "anthropic/claude-3.5-sonnet",
  },
  {
    name: "DeepSeek",
    color: "#4d6bfe",
    endpoint: "https://api.deepseek.com",
    models: ["deepseek-v4-pro", "deepseek-flash"],
    defaultModel: "deepseek-flash",
  },
  {
    name: "Moonshot (Kimi)",
    color: "#a855f7",
    endpoint: "https://api.moonshot.cn/v1",
    models: ["moonshot-v1-8k", "moonshot-v1-32k", "moonshot-v1-128k"],
    defaultModel: "moonshot-v1-8k",
  },
  {
    name: "智谱 (GLM)",
    color: "#8b5cf6",
    endpoint: "https://open.bigmodel.cn/api/paas/v4",
    models: ["glm-4-flash", "glm-4", "glm-4-plus"],
    defaultModel: "glm-4-flash",
  },
  {
    name: "通义千问",
    color: "#0ea5e9",
    endpoint: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    models: ["qwen-turbo", "qwen-plus", "qwen-max", "qwen-long"],
    defaultModel: "qwen-plus",
  },
  {
    name: "Ollama (本地)",
    color: "#000000",
    endpoint: "http://localhost:11434/v1",
    models: ["dolphin3:8b", "llama3.1", "qwen2.5", "mistral", "mixtral"],
    defaultModel: "dolphin3:8b",
  },
  {
    name: "自定义",
    color: "#6b7280",
    endpoint: "",
    models: [],
    defaultModel: "",
  },
];

function ProviderDot({ color, size = 16 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <circle cx="8" cy="8" r="7" fill={color} fillOpacity="0.15" stroke={color} strokeWidth="1.5" />
      <circle cx="8" cy="8" r="3.5" fill={color} />
    </svg>
  );
}

function detectProvider(endpoint: string): Provider | null {
  return PROVIDERS.find((p) => p.endpoint && endpoint.startsWith(p.endpoint)) || null;
}

export default function ApiSettings() {
  const { settings, setSettings } = useAppStore();
  const [form, setForm] = useState<Settings | null>(null);
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [testStatus, setTestStatus] = useState<"idle" | "testing" | "success" | "error">("idle");
  const [testMsg, setTestMsg] = useState("");
  const [showProviders, setShowProviders] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<Provider | null>(null);
  const initializedRef = useRef(false);

  useEffect(() => {
    if (settings && !initializedRef.current) {
      initializedRef.current = true;
      setForm({ ...settings });
      setSelectedProvider(detectProvider(settings.apiEndpoint));
    }
  }, [settings]);

  if (!form) return null;

  function selectProvider(provider: Provider) {
    setSelectedProvider(provider);
    if (provider.endpoint) {
      updateField("apiEndpoint", provider.endpoint);
    }
    if (provider.defaultModel) {
      updateField("model", provider.defaultModel);
    }
    setShowProviders(false);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    if (saving) return;
    setSaveError("");
    setSaving(true);
    try {
      apiUrl(form.apiEndpoint, "models");
      if (!form.model.trim()) throw new Error("请输入模型名称");
      if (form.contextTokenBudget !== undefined && (!Number.isInteger(form.contextTokenBudget) || form.contextTokenBudget < 1000 || form.contextTokenBudget > 200000)) throw new Error("输入上下文预算须为 1000—200000 的整数");
      if (!Number.isInteger(form.maxTokens) || form.maxTokens < 1) throw new Error("Max Tokens 必须是正整数");
      const updated = await saveSettings({ generationMode: form.generationMode ?? "standard", apiEndpoint: form.apiEndpoint.trim().replace(/\/+$/, ""), apiKey: form.apiKey.trim(), model: form.model.trim(), temperature: form.temperature, maxTokens: form.maxTokens, contextMessageLimit: form.contextMessageLimit, contextTokenBudget: form.contextTokenBudget ?? 24000, thinkingMode: form.thinkingMode ?? "default" });
      setSettings(updated);
      setForm(updated);
      setSelectedProvider(detectProvider(updated.apiEndpoint));
      setSaved(true);
    } catch (err) { setSaveError(err instanceof Error ? err.message : "保存失败"); }
    finally { setSaving(false); }
  }

  async function handleTest() {
    if (!form || testStatus === "testing") return;
    setTestStatus("testing");
    setTestMsg("");
    const result = await testApiConnection(form.apiEndpoint, form.apiKey);
    setTestStatus(result.ok ? "success" : "error");
    setTestMsg(result.message);
  }

  function updateField<K extends keyof Settings>(key: K, value: Settings[K]) {
    setSaved(false);
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  const hasKey = form.apiKey.length > 0;
  const currentModels = selectedProvider?.models || [];

  return (
    <form onSubmit={handleSave}>
      <fieldset disabled={saving} className="space-y-4">
      {/* Provider selector */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
          API 服务商
        </label>
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowProviders(!showProviders)}
            className="w-full flex items-center justify-between px-3 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 hover:border-blue-400 dark:hover:border-blue-600 transition-colors text-sm"
          >
            <span className="flex items-center gap-2.5">
              <ProviderDot color={selectedProvider?.color || "#6b7280"} />
              <span>{selectedProvider?.name || "选择服务商"}</span>
            </span>
            <ChevronDown
              size={14}
              className={`text-gray-400 transition-transform ${showProviders ? "rotate-180" : ""}`}
            />
          </button>
          {showProviders && (
            <div className="absolute left-0 right-0 top-full mt-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg z-20 overflow-hidden">
              {PROVIDERS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => selectProvider(p)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-left hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors ${
                    selectedProvider?.name === p.name
                      ? "bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400"
                      : "text-gray-700 dark:text-gray-300"
                  }`}
                >
                  <ProviderDot color={p.color} />
                  <div>
                    <div className="font-medium">{p.name}</div>
                    {p.endpoint && (
                      <div className="text-xs text-gray-400 dark:text-gray-500 font-mono">
                        {p.endpoint}
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Endpoint */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
          API Endpoint
        </label>
        <input
          type="text"
          aria-label="API Endpoint"
          value={form.apiEndpoint}
          onChange={(e) => {
            updateField("apiEndpoint", e.target.value);
            setSelectedProvider(detectProvider(e.target.value));
          }}
          placeholder="https://api.openai.com/v1"
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none text-sm font-mono"
        />
      </div>

      {/* API Key */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
          API Key
        </label>
        <div className="relative">
          <input
            type={showKey ? "text" : "password"}
            aria-label="API Key"
            value={form.apiKey}
            onChange={(e) => updateField("apiKey", e.target.value)}
            placeholder="sk-..."
            className="w-full px-3 py-2 pr-10 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none text-sm font-mono"
          />
          <button
            type="button"
            aria-label={showKey ? "隐藏 API Key" : "显示 API Key"}
            onClick={() => setShowKey(!showKey)}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          >
            {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        </div>
        <div className="flex items-center gap-2 mt-1">
          <p className="text-xs text-gray-400">加密保存在本机当前账号；请求时仅发送给你配置的 API 服务商。本地无认证服务可留空。</p>
          {hasKey && (
            <span className="flex items-center gap-1 text-xs text-green-600 dark:text-green-400">
              <CheckCircle size={10} /> 已配置
            </span>
          )}
          {!hasKey && (
            <span className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
              <XCircle size={10} /> 未配置
            </span>
          )}
        </div>
      </div>

      {/* Model */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
          模型
        </label>
        {currentModels.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {currentModels.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => updateField("model", m)}
                className={`px-2.5 py-1 text-xs rounded-md border transition-colors ${
                  form.model === m
                    ? "bg-blue-600 text-white border-blue-600"
                    : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-300 dark:border-gray-600 hover:border-blue-400 dark:hover:border-blue-600"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        ) : (
          <input
            type="text"
            aria-label="模型名称"
            value={form.model}
            onChange={(e) => updateField("model", e.target.value)}
            placeholder="输入模型名称"
            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none text-sm"
          />
        )}
        {currentModels.length > 0 && (
          <input
            type="text"
            aria-label="模型名称"
            value={form.model}
            onChange={(e) => updateField("model", e.target.value)}
            placeholder="或输入自定义模型名称"
            className="mt-1.5 w-full px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none text-xs"
          />
        )}
      </div>

      <div>
        <label className="mb-4 block text-sm">生成策略
          <select value={form.generationMode ?? "standard"} onChange={e => updateField("generationMode", e.target.value as Settings["generationMode"])}
            className="mt-1 block w-full rounded-lg border bg-white p-2 dark:bg-gray-800">
            <option value="economy">节省 · 手动修复状态，小说本地摘记</option>
            <option value="standard">标准 · 自动修复，按会话设置校对</option>
            <option value="careful">精细 · 自动修复并校对每轮剧情</option>
          </select>
          <span className="mt-1 block text-xs text-gray-500">节省模式关闭剧情自动校对。标准和精细模式保存小说时会请求模型选取摘要。修改设定可能需要额外核对旧记忆。</span>
        </label>
        <label htmlFor="thinking-mode" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">思考模式</label>
        <select id="thinking-mode" value={isDeepSeekEndpoint(form.apiEndpoint) ? form.thinkingMode ?? "default" : "default"} disabled={!isDeepSeekEndpoint(form.apiEndpoint)} onChange={(e) => updateField("thinkingMode", e.target.value as Settings["thinkingMode"])} className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 disabled:opacity-50">
          <option value="default">跟随服务商默认</option>
          <option value="disabled">关闭思考（直接生成正文）</option>
          <option value="enabled">开启思考</option>
        </select>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{isDeepSeekEndpoint(form.apiEndpoint) ? 'DeepSeek 默认开启思考。选择关闭并保存后，从下一次请求生效，适用于对话、群聊、小说和文本优化；模型名称保持不变。' : '此开关适用于 DeepSeek 官方接口（https://api.deepseek.com）。其他服务商与中转接口保持各自默认，不发送此参数。'}</p>
      </div>

      <label className="mb-4 block text-sm text-gray-700 dark:text-gray-300">
        输入上下文预算（估算 tokens）
        <input aria-label="输入上下文预算" type="number" min={1000} max={200000} step={1000} value={form.contextTokenBudget ?? 24000}
          onChange={e => updateField("contextTokenBudget", Number(e.target.value))} className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-2 dark:border-gray-600 dark:bg-gray-800" />
        <span className="mt-1 block text-xs text-gray-500">同时计算设定、记忆和历史；优先保留当前指令与设定，再减少旧消息。需另为 Max Tokens 留出模型空间。</span>
      </label>
      {/* Temperature & Max Tokens */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Temperature: {form.temperature}
          </label>
          <input
            type="range"
            min="0"
            max="2"
            step="0.1"
            value={form.temperature}
            onChange={(e) => updateField("temperature", parseFloat(e.target.value))}
            className="w-full"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Max Tokens
          </label>
          <input
            type="number"
            min={1}
            step={1}
            value={form.maxTokens}
            onChange={(e) => updateField("maxTokens", parseInt(e.target.value) || 2048)}
            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none text-sm"
          />
        </div>
      </div>

      {/* Context limit */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
          上下文消息数限制: {form.contextMessageLimit}
        </label>
        <input
          type="range"
          min="5"
          max="100"
          step="5"
          value={form.contextMessageLimit}
          onChange={(e) => updateField("contextMessageLimit", parseInt(e.target.value))}
          className="w-full"
        />
      </div>

      {saveError && <p role="alert" className="text-sm text-red-600">{saveError}</p>}
      {/* Actions */}
      <div className="flex items-center justify-between pt-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTest}
            disabled={testStatus === "testing" || !form.apiEndpoint.trim()}
            className="px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50 transition-colors text-gray-700 dark:text-gray-300"
          >
            {testStatus === "testing" ? (
              <span className="flex items-center gap-1">
                <Loader2 size={12} className="animate-spin" /> 测试中...
              </span>
            ) : (
              "测试连接"
            )}
          </button>
          {testMsg && (
            <span
              className={`text-xs ${
                testStatus === "success"
                  ? "text-green-600 dark:text-green-400"
                  : testStatus === "error"
                  ? "text-red-600 dark:text-red-400"
                  : "text-gray-400"
              }`}
            >
              {testMsg}
            </span>
          )}
        </div>
        <button
          type="submit"
          disabled={saving}
          className={`px-4 py-2 text-sm rounded-lg transition-colors ${
            saved ? "bg-green-600 text-white" : "bg-blue-600 text-white hover:bg-blue-700"
          }`}
        >
          {saving ? "保存中..." : saved ? "已保存" : "保存设置"}
        </button>
      </div>
      </fieldset>
    </form>
  );
}

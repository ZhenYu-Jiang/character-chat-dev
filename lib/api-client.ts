import type { ChatMessage, Settings } from "./types";
import { fitContextBudget, type ContextBudgetInfo } from "./context-budget";
import { checkBudget, countUsage, usageFor, type TokenUsage } from "./token-usage";
import { createSSEParser } from "./sse";

export interface ChatOptions {
  jsonOutput?: boolean;
  generationMode?: Settings["generationMode"];
  usageScope?: string;
  onUsage?: (usage: TokenUsage) => void;
  contextTokenBudget?: number;
  onContext?: (info: ContextBudgetInfo) => void;
  apiEndpoint: string;
  apiKey: string;
  model: string;
  temperature: number;
  maxTokens: number;
  messages: ChatMessage[];
  onChunk: (content: string) => void;
  signal?: AbortSignal;
  timeoutMs?: number;
  thinking?: "enabled" | "disabled";
  thinkingMode?: Settings["thinkingMode"];
}

export class IncompleteReplyError extends Error {
  constructor(public readonly content: string, maxTokens: number) {
    super(`模型输出达到上限被截断（Max Tokens: ${maxTokens}），内容未完成，状态和记忆没有更新。请提高输出额度或缩短篇幅后重新生成。`);
    this.name = "IncompleteReplyError";
  }
}

/** The UI switch uses DeepSeek's native parameter, not a universal API option. */
export function isDeepSeekEndpoint(endpoint: string): boolean {
  try { const url = new URL(endpoint.trim()); return url.protocol === "https:" && url.hostname === "api.deepseek.com"; }
  catch { return false; }
}

function parseErrorMessage(status: number, body: string): string {
  try {
    const json = JSON.parse(body);
    const code = json?.error?.code || json?.error?.type || "";
    const msg = json?.error?.message || "";

    const errorMap: Record<string, string> = {
      insufficient_balance: "账户余额不足，请前往对应平台充值",
      invalid_api_key: "API Key 无效，请检查是否正确",
      invalid_authentication: "认证失败，请检查 API Key",
      rate_limit_reached: "请求频率超限，请稍后再试",
      model_not_found: `模型不存在，请在设置中检查模型名称`,
      server_error: "API 服务器内部错误，请稍后再试",
      overloaded: "API 服务器繁忙，请稍后再试",
    };

    if (errorMap[code]) return errorMap[code];
    if (msg.includes("Insufficient Balance")) return "账户余额不足，请前往对应平台充值";
    if (msg.includes("Invalid API Key")) return "API Key 无效，请检查是否正确";
    if (msg.includes("Rate limit")) return "请求频率超限，请稍后再试";

    return msg || `API 错误 (${status})`;
  } catch {
    if (status === 401) return "API Key 无效或已过期";
    if (status === 402) return "账户余额不足，请前往对应平台充值";
    if (status === 403) return "没有权限访问该接口";
    if (status === 404) return "API 端点不存在，请检查 Endpoint 设置";
    if (status === 429) return "请求频率超限，请稍后再试";
    if (status >= 500) return "API 服务器错误，请稍后再试";
    return `API 错误 (${status})`;
  }
}

function emptyReplyError(finishReason: unknown, maxTokens: number, hasReasoning: boolean): Error {
  if (finishReason === "length") {
    return new Error(`${hasReasoning ? "模型的思考已占满输出额度，尚未生成正文" : "输出额度已耗尽，尚未生成正文"}。请在设置中调高 Max Tokens 后重试（当前 ${maxTokens}）。`);
  }
  return new Error("模型返回了空回复，请检查模型和参数");
}

export function apiUrl(endpoint: string, path: string): string {
  let url: URL;
  try { url = new URL(endpoint.trim()); }
  catch { throw new Error("请输入有效的 API Endpoint"); }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error("API Endpoint 必须是不含认证信息、查询参数或片段的 HTTP(S) 地址");
  }
  return `${url.href.replace(/\/+$/, "")}/${path}`;
}

export async function streamChat(options: ChatOptions): Promise<string> {
  const { apiEndpoint, apiKey, model, temperature, maxTokens, messages, onChunk, signal, timeoutMs = 90000 } =
    options;
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  if (signal?.aborted) abort();
  else signal?.addEventListener("abort", abort, { once: true });
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const resetTimeout = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  };
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const report = typeof window === "undefined" ? null : await import("./usage-report")
    .then(module => module.usageReporter(options.usageScope))
    .catch(() => { window.dispatchEvent(new Event("usage-error")); return null; });
  let measured: Parameters<typeof usageFor>[0];
  let fullContent = "";
  let reasoning = "";
  let estimatedInput = 0;
  resetTimeout();
  try {
    const context = fitContextBudget(messages, options.contextTokenBudget);
    options.onContext?.(context.info);
    estimatedInput = context.info.estimatedTokens;
    checkBudget(signal, estimatedInput, maxTokens);
    const url = apiUrl(apiEndpoint, "chat/completions");
    const thinking = options.thinking ?? (isDeepSeekEndpoint(apiEndpoint) && (options.thinkingMode === "enabled" || options.thinkingMode === "disabled") ? options.thinkingMode : undefined);
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey.trim() ? { Authorization: `Bearer ${apiKey.trim()}` } : {}),
      },
      body: JSON.stringify({
        model: model || "gpt-4o",
        messages: context.messages,
        temperature: temperature ?? 0.7,
        max_tokens: maxTokens ?? 2048,
        stream: true,
        ...(["api.openai.com", "api.deepseek.com"].includes(new URL(url).hostname)
          ? { stream_options: { include_usage: true } } : {}),
        ...(options.jsonOutput && isDeepSeekEndpoint(apiEndpoint) ? { response_format: { type: "json_object" } } : {}),
        ...(thinking ? { thinking: { type: thinking } } : {}),
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(parseErrorMessage(response.status, errorText));
    }

    if (response.headers.get("content-type")?.includes("application/json")) {
      const json = await response.json();
      if (json.error) throw new Error(parseErrorMessage(response.status, JSON.stringify(json)));
      measured = json.usage;
      reasoning = json.choices?.[0]?.message?.reasoning_content || "";
      const content = json.choices?.[0]?.message?.content;
      if (typeof content !== "string" || !content.trim()) throw emptyReplyError(json.choices?.[0]?.finish_reason, maxTokens, !!json.choices?.[0]?.message?.reasoning_content);
      fullContent = content;
      onChunk(content);
      if (json.choices?.[0]?.finish_reason === "length") throw new IncompleteReplyError(content, maxTokens);
      return content;
    }
    reader = response.body?.getReader();
    if (!reader) throw new Error("无法读取响应流");

    const decoder = new TextDecoder();
    let finished = false;
    let finishReason: unknown;
    let lastUpdate = 0;
    const parser = createSSEParser((data) => {
      if (finished) return;
      if (data.trim() === "[DONE]") { finished = true; return; }
      let parsed;
      try { parsed = JSON.parse(data); }
      catch { throw new Error("API 返回了无效的流式数据，请重试"); }
      if (parsed.error) throw new Error(parseErrorMessage(response.status, data));
      if (parsed.choices?.[0]?.finish_reason) finishReason = parsed.choices[0].finish_reason;
      if (parsed.usage) measured = parsed.usage;
      reasoning += parsed.choices?.[0]?.delta?.reasoning_content || "";
      const content = parsed.choices?.[0]?.delta?.content;
      if (typeof content === "string") {
        fullContent += content;
        if (Date.now() - lastUpdate >= 32) { onChunk(fullContent); lastUpdate = Date.now(); }
      }
    });
    while (!finished) {
      const { done, value } = await reader.read();
      if (done) { parser.push(decoder.decode()); parser.finish(); break; }
      resetTimeout();
      parser.push(decoder.decode(value, { stream: true }));
    }
    if (!fullContent.trim()) throw emptyReplyError(finishReason, maxTokens, !!reasoning);
    onChunk(fullContent);
    if (finishReason === "length") throw new IncompleteReplyError(fullContent, maxTokens);
    return fullContent;
  } catch (error) {
    if (timedOut) throw new Error("API 长时间未响应，请检查网络或稍后重试");
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
    if (measured || fullContent || reasoning) {
      const usage = usageFor(measured, estimatedInput, fullContent + reasoning);
      options.onUsage?.(usage);
      countUsage(signal, usage);
      void report?.(usage);
    }
    if (reader) { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  }
}

export async function testApiConnection(
  apiEndpoint: string,
  apiKey: string
): Promise<{ ok: boolean; message: string }> {
  try {
    const url = apiUrl(apiEndpoint, "models");
    const res = await fetch(url, {
      headers: apiKey.trim() ? { Authorization: `Bearer ${apiKey.trim()}` } : {},
      signal: AbortSignal.timeout(15000),
    });

    if (res.ok) {
      return { ok: true, message: "连接成功！模型列表接口可访问" };
    } else {
      const text = await res.text();
      return { ok: false, message: parseErrorMessage(res.status, text) };
    }
  } catch (err) {
    return {
      ok: false,
      message: `连接失败: ${err instanceof Error ? err.message : "网络错误"}`,
    };
  }
}

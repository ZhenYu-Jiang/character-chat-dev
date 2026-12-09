"use client";

import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { db, withDataTransaction } from "@/lib/data-store";
import MemoryWorkbench from "@/components/chat/memory-workbench";
import { buildMemoryLayers, emptyMemoryNotebook, validMemoryNotebook } from "@/lib/memory-layers";
import { effectiveStoryFacts, selectStoryFactCuts, withoutRetiredClauses, type StoryFactCut } from "@/lib/story-facts";
import { needsStoryDecision } from "@/lib/story-history";
import { skipStoryReply } from "@/lib/conversation-storage";
import { canRepairStoryState, repairStoryState } from "@/lib/story-state-repair";
import HistoryVersions from "@/components/chat/history-versions";
import DraftStatus from "@/components/chat/draft-status";
import { useComposerDraft } from "@/lib/use-composer-draft";
import PersistentConstraints from "@/components/chat/persistent-constraints";
import { useDeletion } from "@/components/deletion-provider";
import { historySignature } from "@/lib/message-history";
import { saveUserMessage } from "@/lib/conversation-storage";
import { useAppStore } from "@/lib/store";
import { buildContextMessages } from "@/lib/context-builder";
import { regenerationContext } from "@/lib/chat-history";
import { matchConversationLorebook, buildLorebookContext } from "@/lib/lorebook-matcher";
import { conversationMemories, saveStoryReply, branchStoryConversation } from "@/lib/story-session";
import { defaultStoryPreferences, seedStoryState, type StoryInputMode, type StoryPreferences } from "@/lib/story-state";
import { useReadingAnchor } from "@/lib/use-reading-anchor";
import UsageSummary from "@/components/chat/usage-summary";
import { trackTurn } from "@/lib/token-usage";
import ConversationDock from "@/components/chat/conversation-dock";
import StoryControls, { StoryModeSwitch } from "@/components/chat/story-controls";
import StoryGuideEditor from "@/components/chat/story-guide-editor";
import { emptyStoryGuide, type StoryGuide } from "@/lib/story-guide";
import { loadConversationGuide, saveConversationGuide } from "@/lib/story-guide-storage";
import { restoreStoryState, parseStoryResponse, isStoryResponse } from "@/lib/story-parser";
import { buildStorySystemPrompt, buildStoryMaterial } from "@/lib/story-prompt";
import { buildStoryHistory, isUnconfirmedStoryReply, latestConfirmedReply } from "@/lib/story-history";
import { generateReviewedStory } from "@/lib/story-review";
import StoryBoundary from "@/components/chat/story-boundary";
import { RoleAvatar } from "@/components/icons";
import type { Role, Conversation, Message, ChatMessage, Scenario, World, RoleMemory, ContextTrace, MemoryNotebook } from "@/lib/types";
import MessageList from "@/components/chat/message-list";
import ChatInput from "@/components/chat/chat-input";
import { v4 as uuid } from "uuid";
import {
  ArrowLeft,
  GitBranch,
  Volume2,
  VolumeX,
  RefreshCw,
  GitFork,
} from "lucide-react";
import { speak, stopSpeaking } from "@/lib/tts";

export default function ChatPage() {
  const params = useParams();
  const router = useRouter();
  const worldId = params.worldId as string;
  const roleId = params.roleId as string;
  const conversationId = params.conversationId as string;

  const { settings } = useAppStore();
  const openDeletion = useDeletion();

  const [world, setWorld] = useState<World>();
  const [guide, setGuide] = useState<StoryGuide>(emptyStoryGuide);
  const [memories, setMemories] = useState<RoleMemory[]>([]);
  const [inputMode, setInputMode] = useState<StoryInputMode>("story");
  const composer = useComposerDraft(conversationId === "new" ? "roles" : "conversations", conversationId === "new" ? roleId : conversationId);
  const storyEnding = composer.draft.ending;
  const setStoryEnding = (ending: string) => composer.update({ ending });
  const [constraints, setConstraints] = useState("");
  const [memoryNotebook, setMemoryNotebook] = useState<MemoryNotebook>(emptyMemoryNotebook);
  const [preferences, setPreferences] = useState<StoryPreferences>(defaultStoryPreferences);
  const [role, setRole] = useState<Role | null>(null);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [streamingContent, setStreamingContent] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const factCache = useRef(new Map<string, StoryFactCut[]>());
  const [reviewing, setReviewing] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [ttsAvailable, setTtsAvailable] = useState(false);
  const readAloud = useRef(false);
  useEffect(() => {
    setTtsAvailable(!!window.speechSynthesis && typeof SpeechSynthesisUtterance === "function");
  }, []);
  const [branches, setBranches] = useState<Conversation[]>([]);
  const [parentConv, setParentConv] = useState<Conversation | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [loadedId, setLoadedId] = useState("");
  const [loadError, setLoadError] = useState("");
  const requestRef = useRef<AbortController | null>(null);
  useEffect(() => () => { requestRef.current?.abort(); stopSpeaking(); }, [conversationId]);

  const load = useCallback(async () => {
    setLoadedId(""); setLoadError("");
    const r = await db.roles.get(roleId);
    if (!r) { router.replace(`/worlds/${worldId}`); return; }
    setRole(r);
    setConstraints(r.storyConstraints ?? "");
    setMemoryNotebook(r.memoryNotebook ?? emptyMemoryNotebook);
    const loadedWorld = await db.worlds.get(worldId);
    setWorld(loadedWorld);
    setGuide(loadedWorld?.storyGuide ?? emptyStoryGuide);
    setConversation(null);
    setMessages([]);
    setMemories([]);
    setPreferences(defaultStoryPreferences);
    setScenario(null);

    if (conversationId === "new") { setLoadedId(conversationId); return; }

    const conv = await db.conversations.get(conversationId);
    if (!conv) {
      router.push(`/worlds/${worldId}/roles/${roleId}`);
      return;
    }
    const storyGuide = await loadConversationGuide("conversations", conv.id);
    setGuide(storyGuide);
    setConversation({ ...conv, storyGuide });
    setPreferences(conv.storyPreferences ?? defaultStoryPreferences);
    setConstraints(conv.storyConstraints ?? "");
    setMemoryNotebook(conv.memoryNotebook ?? emptyMemoryNotebook);
    setMemories(await conversationMemories(conv.id));

    const msgs = await db.messages
      .where("conversationId")
      .equals(conversationId)
      .sortBy("timestamp");
    setMessages(msgs);

    if (conv.scenarioId) {
      const sc = await db.scenarios.get(conv.scenarioId);
      if (sc) setScenario(sc);
    }

    const childBranches = await db.conversations
      .where("branchOf")
      .equals(conversationId)
      .toArray();
    setBranches(childBranches);

    if (conv.branchOf) {
      const parent = await db.conversations.get(conv.branchOf);
      setParentConv(parent ?? null);
    } else {
      setParentConv(null);
    }
    setLoadedId(conversationId);
  }, [conversationId, worldId, roleId, router]);

  useEffect(() => {
    void load().catch(error => setLoadError(error instanceof Error ? error.message : "会话读取失败"));
  }, [load]);

  useReadingAnchor(messages);
  const currentState = useMemo(() => restoreStoryState(messages, seedStoryState(world, role ? [role] : [])), [messages, world, role]);

  async function saveMemoryNotebook(value: MemoryNotebook) {
    if (requestRef.current || !validMemoryNotebook(value)) throw new Error("请检查记忆内容并等待当前回复结束");
    const count = conversation ? await db.conversations.update(conversation.id, { memoryNotebook: value })
      : await db.roles.update(roleId, { memoryNotebook: value });
    if (!count) throw new Error("会话或角色已删除");
    setMemoryNotebook(value);
  }
  async function saveConstraints(value: string) {
    if (requestRef.current) throw new Error("请等待当前回复完成");
    const count = conversation ? await db.conversations.update(conversation.id, { storyConstraints: value })
      : await db.roles.update(roleId, { storyConstraints: value });
    if (!count) throw new Error("会话或角色已删除");
    setConstraints(value);
  }

  async function saveGuide(value: StoryGuide) {
    if (requestRef.current) throw new Error("请等待当前回复完成");
    if (conversation) await saveConversationGuide("conversations", conversation.id, value);
    setGuide(value);
    setConversation((prev) => prev ? { ...prev, storyGuide: value } : prev);
  }

  async function savePreferences(value: StoryPreferences) {
    try {
      if (conversation) await db.conversations.update(conversation.id, { storyPreferences: value });
      setPreferences(value);
      setConversation((prev) => prev ? { ...prev, storyPreferences: value } : prev);
    } catch (err) { setErrorMsg("创作设置保存失败：" + (err instanceof Error ? err.message : "未知错误")); }
  }

  async function handleSend(text: string, historySnapshot?: Message[], existingUser?: Message, replaceId?: string, edited = false) {
    if (!role || loadedId !== conversationId || requestRef.current) return;
    if (!existingUser && needsStoryDecision(messages.at(-1))) { setErrorMsg("请先修复、重试或跳过上一轮正文"); return; }

    if (!settings || !settings.apiEndpoint.trim()) {
      setErrorMsg("请先在设置中配置 API Endpoint");
      return;
    }

    const controller = new AbortController();
    requestRef.current = controller;
    setIsLoading(true);
    setStreamingContent("");
    setErrorMsg(null);
    try {

      const baseMessages = historySnapshot ?? messages;

      let conv = conversation;
      if (!conv) {
        const convId = conversationId === "new" ? uuid() : conversationId;
        conv = {
          id: convId,
          roleId: role.id,
          worldId,
          scenarioId: null,
          title: text.slice(0, 30) + (text.length > 30 ? "..." : ""),
          branchOf: null,
          storyPreferences: preferences,
          storyConstraints: constraints,
          memoryNotebook,
          storyGuide: guide,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        const newConversation = conv;
        await withDataTransaction("rw", async (db) => {
          if (!(await db.worlds.get(worldId)) || !(await db.roles.get(role.id))) throw new Error("世界观或角色已被删除，请返回列表");
          await db.conversations.add(newConversation);
          if (conversationId === "new") await db.roles.update(role.id, { storyConstraints: undefined, memoryNotebook: undefined });
        });
        setConversation(conv);

      }

      const userMsg: Message = existingUser ?? {
        id: uuid(),
        conversationId: conv.id,
        role: "user",
        content: text,
        timestamp: new Date(),
        inputMode,
        storyEnding: inputMode === "story" ? storyEnding.trim() : undefined,
        storyConstraints: constraints,
        storyPacing: preferences.pacing ?? "guided",
        storyGuide: guide,
      };
      const mode = existingUser ? existingUser.inputMode ?? "story" : inputMode;
      if (!existingUser) {
        await saveUserMessage(userMsg);
        setMessages((prev) => [...prev, userMsg]);
        composer.clearSent(text, mode === "story" ? storyEnding : undefined);
      }


      const matchedEntries = await matchConversationLorebook(worldId, text, baseMessages);
      const lorebookContext = buildLorebookContext(matchedEntries);

      const baseIds = new Set(baseMessages.map(message => message.id));
      const scopedMemories = (await conversationMemories(conv.id, replaceId)).filter(memory => memory.sourceMessageId ? baseIds.has(memory.sourceMessageId) : !replaceId || +new Date(memory.createdAt) < +new Date(userMsg.timestamp));
      const usageScope = "chat/" + conv.id;
      const trace: ContextTrace = { memoryText: "", memoryTotal: 0, memoryIncluded: 0,
        loreNames: matchedEntries.map(entry => entry.name), constraints: userMsg.storyConstraints };
      const facts = await effectiveStoryFacts(scopedMemories, baseMessages, restoreStoryState(baseMessages, seedStoryState(world, [role])),
        { ...settings, signal: controller.signal, usageScope, onUsage: trackTurn(trace) }, factCache.current);
      const beforeState = facts.state;

      const summaries = await db.summaryRecords
        .where("conversationId")
        .equals(conv.id)
        .sortBy("createdAt");
      const includedIds = new Set(baseMessages.filter((m) => m.inputMode !== "query" && !isUnconfirmedStoryReply(m)).map((m) => m.id));
      const validSummaries = summaries.filter((summary) => summary.originalMessageIds.every((id) => includedIds.has(id)));
      const summaryText = validSummaries[validSummaries.length - 1]?.summary;

      const allMessages = [...baseMessages, userMsg];
      const recalled = buildMemoryLayers(facts.sources, text, memoryNotebook);
      trace.memoryText = recalled.text;
      trace.memoryTotal = recalled.totalCount;
      trace.memoryIncluded = recalled.includedCount;
      const history: ChatMessage[] = buildStoryHistory(allMessages, true, beforeState, recalled.text, guide, preferences);

      const lastAssistantMsg = latestConfirmedReply(baseMessages);
      const legacy = lastAssistantMsg && !lastAssistantMsg.storyState ? parseStoryResponse(lastAssistantMsg.content).panels.map((p) => p.content).join("\n") : "";
      const material = buildStoryMaterial(beforeState, {
        scenario: scenario?.scenarioContext, lorebook: lorebookContext,
        summary: summaryText, legacy,
      });
      const enhancedPrompt = buildStorySystemPrompt(material, { mode, preferences });

      // 素材（场景/世界书/摘要）已并入 enhancedPrompt，这里不再重复注入
      const contextMessages = buildContextMessages(
        enhancedPrompt,
        null,
        null,
        null,
        history,
        settings.contextMessageLimit
      );

      const result = await generateReviewedStory({
        apiEndpoint: settings.apiEndpoint,
        apiKey: settings.apiKey,
        model: settings.model,
        temperature: settings.temperature,
        maxTokens: settings.maxTokens,
        generationMode: settings.generationMode, usageScope, onUsage: trackTurn(trace),
        contextTokenBudget: settings.contextTokenBudget, onContext: info => { trace.request ??= info; },
        thinkingMode: settings.thinkingMode,
        signal: controller.signal,
        messages: contextMessages,
        previous: beforeState, mode, preferences,
        reviewInput: { instruction: text + (userMsg.storyConstraints ? '\n[持续剧情约束]\n' + userMsg.storyConstraints : ''), ending: userMsg.storyEnding, material },
        onPhase: (phase) => setReviewing(phase === "reviewing"),
        onChunk: (content) => setStreamingContent(content),
      });

      const { content: fullContent, resolved, review } = result;
      const storyFactCuts = mode === "settings" && !resolved.warning
        ? await selectStoryFactCuts(text, [...facts.sources.map(s => s.content), ...beforeState.recentEvents], { ...settings, signal: controller.signal, usageScope, onUsage: trackTurn(trace) }) : undefined;
      if (storyFactCuts?.length) resolved.state.recentEvents = resolved.state.recentEvents.map(event => withoutRetiredClauses(event, storyFactCuts)).filter(Boolean);
      if (replaceId && review?.status === "failed") throw new Error("本次校对未完成，原回复已保留。请重试。");
      if (replaceId && mode !== "query" && resolved.warning) throw new Error("本次状态信息未通过校验，原回复和记忆已保留。请重试。");
      const assistantMsg: Message = {
        id: uuid(),
        conversationId: conv.id,
        role: "assistant",
        content: fullContent,
        timestamp: new Date(),
        contextTrace: trace, truncated: result.truncated, stateRepaired: result.stateRepaired,
        storyFactCuts, storyFactCutsVersion: storyFactCuts ? 1 : undefined,
        inputMode: mode, storyState: resolved.state, storyWarning: resolved.warning, storyReview: review,
      };
      controller.signal.throwIfAborted();
      await saveStoryReply(conv, assistantMsg, resolved.memories, replaceId, historySignature(existingUser ? messages : [...baseMessages, userMsg]), edited ? userMsg : undefined);
      setMemories(await conversationMemories(conv.id));
      setMessages(await db.messages.where("conversationId").equals(conv.id).sortBy("timestamp"));
      setStreamingContent("");

      if (readAloud.current && !controller.signal.aborted && fullContent) {
        const spoken = isStoryResponse(fullContent)
          ? parseStoryResponse(fullContent).narrative
          : fullContent;
        if (spoken.trim()) speak(spoken);
      }

      if (conversationId === "new") {
        window.history.replaceState(null, "", `/worlds/${worldId}/roles/${roleId}/chat/${conv.id}`);
      }

    } catch (err) {
      setErrorMsg(controller.signal.aborted ? "已停止生成，可以重新生成回复。" : "发送失败: " + (err instanceof Error ? err.message : "未知错误"));
    } finally {
      setReviewing(false);
      requestRef.current = null;
      setStreamingContent("");
      setIsLoading(false);
    }
  }

  async function handleSkip() {
    const reply = messages.at(-1);
    if (!conversation || !reply || requestRef.current || !needsStoryDecision(reply)) return;
    try {
      await skipStoryReply("single", conversation.id, reply.id, historySignature(messages));
      await load();
    } catch (err) { setErrorMsg(err instanceof Error ? err.message : "跳过本轮失败"); }
  }

  async function handleRepairState() {
    const reply = messages.at(-1); const instruction = messages.at(-2);
    if (!conversation || !role || !settings || !reply || !instruction || requestRef.current || !canRepairStoryState(reply)) return;
    const controller = new AbortController(); requestRef.current = controller; setIsLoading(true); setErrorMsg(null);
    try {
      const previous = restoreStoryState(messages.slice(0, -1), seedStoryState(world, [role]));
      const contextTrace: ContextTrace = reply.contextTrace ? structuredClone(reply.contextTrace) :
        { memoryText: "", memoryTotal: 0, memoryIncluded: 0, loreNames: [] };
      const result = await repairStoryState(reply.content, { ...settings, signal: controller.signal, previous, preferences,
        usageScope: "chat/" + conversation.id, onUsage: trackTurn(contextTrace),
        instruction: instruction.content, ending: instruction.storyEnding, constraints: instruction.storyConstraints });
      controller.signal.throwIfAborted();
      await saveStoryReply(conversation, { ...reply, content: result.content, storyState: result.resolved.state,
        contextTrace, storyWarning: undefined, stateRepaired: true }, result.resolved.memories, reply.id, historySignature(messages));
      await load();
    } catch (err) { setErrorMsg(controller.signal.aborted ? "已停止修复，原记录保留。" : (err instanceof Error ? err.message : "状态修复失败")); }
    finally { requestRef.current = null; setIsLoading(false); }
  }

  async function handleBranch() {
    if (!conversation || !messages.length || requestRef.current) return;
    try {
      const branchId = await branchStoryConversation(conversation, messages);
      router.push(`/worlds/${worldId}/roles/${roleId}/chat/${branchId}`);
    } catch (err) { setErrorMsg("创建分支失败：" + (err instanceof Error ? err.message : "未知错误")); }
  }

  async function handleRegenerate(replyId?: string, editedText?: string) {
    if (requestRef.current) return;
    const context = regenerationContext(messages, replyId);
    if (!context) return;
    const input = editedText ? { ...context.user, content: editedText } : context.user;
    await handleSend(input.content, context.history, input, context.replaceId, !!editedText);
  }

  if (loadError) return <div role="alert" className="m-6 space-y-3"><p>{loadError}</p><button className="text-blue-600" onClick={() => { void load().catch(error => setLoadError(error.message)); }}>重新加载会话</button></div>;
  if (!role || loadedId !== conversationId) {
    return (
      <div className="flex-1 flex items-center justify-center text-gray-400">加载中...</div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950">
        <div className="flex items-center gap-3">
          <Link
            href={`/worlds/${worldId}/roles/${roleId}`}
            className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg text-gray-500"
          >
            <ArrowLeft size={16} />
          </Link>
            <RoleAvatar color={role.avatar || "#6b7280"} name={role.name} size={32} />
          <div>
            <div className="font-medium text-sm text-gray-900 dark:text-gray-100">{role.name}</div>
            {conversation && (
              <div className="text-xs text-gray-400">{conversation.title}</div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => handleRegenerate()}
            disabled={isLoading || !messages.some((m) => m.role === "user")}
            className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg text-gray-500 disabled:opacity-30"
            title="重新生成"
          >
            <RefreshCw size={16} />
          </button>
          <button
            onClick={handleBranch}
            disabled={isLoading || messages.length === 0}
            className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg text-gray-500 disabled:opacity-30"
            title="创建分支"
          >
            <GitBranch size={16} />
          </button>
          <button
            disabled={!ttsAvailable}
            aria-pressed={ttsEnabled}
            onClick={() => {
              readAloud.current = !readAloud.current;
              if (!readAloud.current) stopSpeaking();
              setTtsEnabled(readAloud.current);
            }}
            className={`p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg ${
              ttsEnabled ? "text-blue-500" : "text-gray-500"
            }`}
            title={!ttsAvailable ? "当前浏览器不支持朗读" : ttsEnabled ? "关闭语音" : "开启语音"}
          >
            {ttsEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
        </div>
      </div>

      {(parentConv || branches.length > 0) && conversation && (
        <div className="flex items-center gap-2 px-4 py-2 bg-amber-50 dark:bg-amber-900/20 border-b border-amber-200 dark:border-amber-800 text-xs overflow-x-auto">
          <GitFork size={12} className="text-amber-600 dark:text-amber-400 shrink-0" />
          {parentConv && (
            <Link
              href={`/worlds/${worldId}/roles/${roleId}/chat/${parentConv.id}`}
              className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-900/60 whitespace-nowrap"
            >
              ← {parentConv.title}
            </Link>
          )}
          {parentConv && branches.length > 0 && (
            <span className="text-amber-400">|</span>
          )}
          {branches.map((b) => (
            <Link
              key={b.id}
              href={`/worlds/${worldId}/roles/${roleId}/chat/${b.id}`}
              className={`px-2 py-0.5 rounded whitespace-nowrap ${
                b.id === conversation.id
                  ? "bg-amber-500 text-white"
                  : "bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-900/60"
              }`}
            >
              {b.title}
            </Link>
          ))}
          {!parentConv && branches.length > 0 && (
            <span className="px-2 py-0.5 rounded bg-amber-500 text-white whitespace-nowrap">
              {conversation.title} (当前)
            </span>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 px-4 py-2.5 bg-red-50 dark:bg-red-900/20 border-b border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" x2="12" y1="8" y2="12" />
            <line x1="12" x2="12.01" y1="16" y2="16" />
          </svg>
          <span className="flex-1">{errorMsg}</span>
          {(errorMsg.includes("余额") || errorMsg.includes("API Key") || errorMsg.includes("认证") || errorMsg.includes("模型")) && (
            <Link
              href="/settings"
              className="shrink-0 px-2 py-0.5 bg-red-100 dark:bg-red-900/40 rounded text-red-600 dark:text-red-400 hover:bg-red-200 dark:hover:bg-red-900/60 text-xs"
            >
              前往设置
            </Link>
          )}
          <button
            onClick={() => setErrorMsg(null)}
            className="shrink-0 p-0.5 hover:bg-red-100 dark:hover:bg-red-900/40 rounded"
          >
            ✕
          </button>
        </div>
      )}

      <MemoryWorkbench onCut={load} messages={messages} memories={memories} value={memoryNotebook} onSave={saveMemoryNotebook} disabled={isLoading} />
      {conversation && <HistoryVersions kind="single" id={conversation.id} messages={messages} disabled={isLoading} onRestored={load} />}
      <MessageList
        memories={memories}
        initialState={seedStoryState(world, [role])}
        currentState={currentState}
        messages={messages}
        onFavorite={(id, favorite) => setMessages(rows => rows.map(row => row.id === id ? { ...row, favorite } : row))}
        onEdit={handleRegenerate}
        onRegenerate={handleRegenerate}
        canRegenerate={(id) => !!regenerationContext(messages, id)}
        onDelete={(message) => { if (!requestRef.current) openDeletion({ kind: "message", id: message.id, label: "这条消息及后续内容" }, async () => { stopSpeaking(); setStreamingContent(""); await load(); }); }}
        roleName={role.name}
        roleAvatar={role.avatar}
        streamingContent={streamingContent}
        isLoading={isLoading}
      />

      {needsStoryDecision(messages.at(-1)) && <div role="status" className="flex items-center justify-between gap-3 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
        <span>上一轮正文尚未计入剧情。可以修复或重新生成，也可以从上次确认的位置继续。</span>
        <button type="button" disabled={isLoading} onClick={handleSkip} className="shrink-0 underline">跳过本轮</button>
      </div>}
      {reviewing && <p role="status" className="px-4 py-2 text-sm text-blue-600 dark:text-blue-400">正在核对剧情与人物状态，完成后保存…</p>}
      {messages.at(-1)?.role === "user" && <button type="button" disabled={isLoading} onClick={() => handleRegenerate()} className="mx-4 my-2 self-start rounded-lg border border-blue-500 px-3 py-1.5 text-sm text-blue-600 dark:text-blue-400 disabled:opacity-50">重新生成回复</button>}
      {messages.at(-1) && !messages.at(-1)?.storySkipped && canRepairStoryState(messages.at(-1)!) && <button type="button" disabled={isLoading} onClick={handleRepairState} className="mx-4 my-1 self-start rounded-lg border border-blue-500 px-3 py-1.5 text-sm text-blue-600 disabled:opacity-50 dark:text-blue-400">仅修复状态</button>}
      <ConversationDock key={conversationId}
        actions={reading => reading && isLoading ? <button type="button" onClick={() => requestRef.current?.abort()} className="rounded-lg bg-red-600 px-2.5 py-2 text-xs text-white">停止生成</button> : null}
        modes={<StoryModeSwitch mode={inputMode} onModeChange={setInputMode} disabled={isLoading} />}
        summary={[inputMode === "query" ? "询问／假设，不改变剧情" : inputMode === "settings" ? "修改设定，不续写剧情" : `${preferences.pacing === 'free' ? '自由续写' : '跟随指令'} · 正文约 ${preferences.minWords}–${preferences.maxWords} 字`, constraints ? "持续约束生效" : "", storyEnding.trim() ? "本轮边界已设" : ""].filter(Boolean).join(" · ")}
        settings={() => <>
          <UsageSummary conversation={conversation?.id} />
          <StoryGuideEditor value={guide} onSave={saveGuide} disabled={isLoading} />
          <StoryControls hideMode mode={inputMode} onModeChange={setInputMode} preferences={preferences} onPreferencesChange={savePreferences} disabled={isLoading} />
          <PersistentConstraints value={constraints} onSave={saveConstraints} disabled={isLoading} />
          <StoryBoundary input={composer.draft.text} mode={inputMode} ending={storyEnding} onChange={setStoryEnding} disabled={isLoading} />
        </>}>
      <ChatInput embedded draftStatus={<DraftStatus ready={composer.ready} status={composer.status} error={composer.error} onRetry={composer.retry} />}
        value={composer.draft.text} onChange={(text) => composer.update({ text })}
        onSend={handleSend}
        onStop={() => requestRef.current?.abort()}
        disabled={isLoading || !composer.ready}
        placeholder={!settings?.apiEndpoint ? "请先在设置中配置 API 地址..." : inputMode === "query" ? "询问已知事实或讨论假设，不改变当前剧情…" : inputMode === "settings" ? "说明需要修改的设定，本轮不推进剧情…" : "描述接下来发生的事，或直接输入剧情指令…"}
      />
      </ConversationDock>
    </div>
  );
}

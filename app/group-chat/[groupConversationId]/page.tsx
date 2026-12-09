"use client";

import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/data-store";
import MemoryWorkbench from "@/components/chat/memory-workbench";
import { buildMemoryLayers, emptyMemoryNotebook, validMemoryNotebook } from "@/lib/memory-layers";
import { effectiveStoryFacts, selectStoryFactCuts, withoutRetiredClauses, type StoryFactCut } from "@/lib/story-facts";
import { needsStoryDecision } from "@/lib/story-history";
import { skipStoryReply } from "@/lib/conversation-storage";
import { canRepairStoryState, repairStoryState } from "@/lib/story-state-repair";
import HistoryVersions from "@/components/chat/history-versions";
import { branchGroupConversation } from "@/lib/history-versions";
import { groupMemorySources } from "@/lib/group-memory";
import { previousStoryStates } from "@/lib/story-diff";
import { selectGroupSpeakers } from "@/lib/group-speakers";
import ContextDetails from "@/components/chat/context-details";
import StateChanges from "@/components/chat/state-changes";
import DraftStatus from "@/components/chat/draft-status";
import { useComposerDraft } from "@/lib/use-composer-draft";
import PersistentConstraints from "@/components/chat/persistent-constraints";
import { useDeletion } from "@/components/deletion-provider";
import MessageActions from "@/components/chat/message-actions";
import MessageComposer from "@/components/chat/message-composer";
import { assertHistory, historySignature } from "@/lib/message-history";
import { buildGroupChatHistory, selectGroupHistoryMessages } from "@/lib/group-chat-history";
import { autoDialogueInstruction, hasStoryProgress, waitForAutoTurn } from "@/lib/group-chat-automation";
import { saveGroupMessage } from "@/lib/conversation-storage";
import { useAppStore } from "@/lib/store";
import type { Role, GroupConversation, GroupMessage, World, SpeakerSettings, ContextTrace, MemoryNotebook } from "@/lib/types";
import { RoleAvatar, UserAvatarSvg } from "@/components/icons";
import StructuredMessage from "@/components/structured-message";
import StoryMessage from "@/components/story-message";
import { buildStoryMaterial } from "@/lib/story-prompt";
import { buildStoryHistory, storyContinuityContext, isUnconfirmedStoryReply } from "@/lib/story-history";
import StoryBoundary from "@/components/chat/story-boundary";
import { matchConversationLorebook, buildLorebookContext } from "@/lib/lorebook-matcher";
import { messageMemorySources, type MemorySource } from "@/lib/story-memory";
import { defaultStoryPreferences, seedStoryState, type StoryInputMode, type StoryPreferences } from "@/lib/story-state";
import { useReadingAnchor } from "@/lib/use-reading-anchor";
import FavoriteButton from "@/components/chat/favorite-button";
import UsageSummary from "@/components/chat/usage-summary";
import { trackTurn, limitAutoRun } from "@/lib/token-usage";
import ConversationDock from "@/components/chat/conversation-dock";
import StoryControls, { StoryModeSwitch } from "@/components/chat/story-controls";
import StoryGuideEditor from "@/components/chat/story-guide-editor";
import { emptyStoryGuide, type StoryGuide } from "@/lib/story-guide";
import { loadConversationGuide, saveConversationGuide } from "@/lib/story-guide-storage";
import { restoreStoryState, isStoryResponse } from "@/lib/story-parser";
import { streamGroupChat, generateStoryMode } from "@/lib/group-chat-api";
import { v4 as uuid } from "uuid";
import { ArrowLeft, BookOpen, MessageCircle } from "lucide-react";

export default function GroupChatDetailPage() {
  const params = useParams();
  const router = useRouter();
  const groupConvId = params.groupConversationId as string;
  const { settings } = useAppStore();
  const openDeletion = useDeletion();

  const [world, setWorld] = useState<World>();
  const [guide, setGuide] = useState<StoryGuide>(emptyStoryGuide);
  const [inputMode, setInputMode] = useState<StoryInputMode>("story");
  const composer = useComposerDraft("groupConversations", groupConvId);
  const storyEnding = composer.draft.ending;
  const setStoryEnding = (ending: string) => composer.update({ ending });
  const [constraints, setConstraints] = useState("");
  const [memoryNotebook, setMemoryNotebook] = useState<MemoryNotebook>(emptyMemoryNotebook);
  const [speakers, setSpeakers] = useState<SpeakerSettings>({ mode: "ordered", mutedRoleIds: [] });
  const [speakingName, setSpeakingName] = useState("");
  const [autoSettings, setAutoSettings] = useState<import("@/lib/types").AutoDialogueSettings>({ roundLimit: 5, delayMs: 1500 });
  const [pausePending, setPausePending] = useState(false);
  const pauseRef = useRef(false);
  const gapRef = useRef<AbortController | null>(null);
  function pauseAfterRound() { pauseRef.current = true; setPausePending(true); gapRef.current?.abort(); }
  const [preferences, setPreferences] = useState<StoryPreferences>(defaultStoryPreferences);
  const [gc, setGc] = useState<GroupConversation | null>(null);
  const [members, setMembers] = useState<Role[]>([]);
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const input = composer.draft.text;
  const setInput = (text: string) => composer.update({ text });
  const [isLoading, setIsLoading] = useState(false);
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoRounds, setAutoRounds] = useState(0);
  const autoRef = useRef(false);
  const factCache = useRef(new Map<string, StoryFactCut[]>());
  const [reviewing, setReviewing] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [loadedId, setLoadedId] = useState("");
  const [loadError, setLoadError] = useState("");
  const requestRef = useRef<AbortController | null>(null);
  useEffect(() => () => requestRef.current?.abort(), []);
  useEffect(() => {
    const pause = () => { if (document.hidden && autoRef.current) requestRef.current?.abort(); };
    document.addEventListener("visibilitychange", pause);
    return () => document.removeEventListener("visibilitychange", pause);
  }, []);

  const load = useCallback(async () => {
    setLoadedId(""); setLoadError("");
    const conv = await db.groupConversations.get(groupConvId);
    if (!conv) {
      router.push("/group-chat");
      return;
    }
    const storyGuide = await loadConversationGuide("groupConversations", conv.id);
    setGuide(storyGuide);
    setGc({ ...conv, storyGuide });
    setPreferences(conv.storyPreferences ?? defaultStoryPreferences);
    setConstraints(conv.storyConstraints ?? "");
    setMemoryNotebook(conv.memoryNotebook ?? emptyMemoryNotebook);
    setSpeakers(conv.speakerSettings ?? { mode: "ordered", mutedRoleIds: [] });
    setAutoSettings(conv.autoSettings ?? { roundLimit: 5, delayMs: 1500 });
    setWorld(await db.worlds.get(conv.worldId));
    const roles = await Promise.all(conv.memberRoleIds.map((id) => db.roles.get(id)));
    setMembers(roles.filter(Boolean) as Role[]);
    const msgs = await db.groupMessages
      .where("groupConversationId")
      .equals(groupConvId)
      .sortBy("timestamp");
    setMessages(msgs);
    setLoadedId(groupConvId);
  }, [groupConvId, router]);

  useEffect(() => {
    void load().catch(error => setLoadError(error instanceof Error ? error.message : "会话读取失败"));
  }, [load]);

  const previousStates = useMemo(() => previousStoryStates(messages, seedStoryState(world, members)), [messages, world, members]);
  const currentState = useMemo(() => restoreStoryState(messages, seedStoryState(world, members)), [messages, world, members]);
  async function saveMemoryNotebook(value: MemoryNotebook) {
    if (!gc || requestRef.current || !validMemoryNotebook(value)) throw new Error("请检查记忆内容并等待当前回复结束");
    if (!await db.groupConversations.update(gc.id, { memoryNotebook: value })) throw new Error("会话已删除");
    setMemoryNotebook(value);
  }
  async function saveSpeakers(value: SpeakerSettings) {
    if (!gc) return;
    const previous = speakers;
    setSpeakers(value);
    try {
      if (!await db.groupConversations.update(gc.id, { speakerSettings: value })) throw new Error("群聊已删除");
    } catch (err) { setSpeakers(current => current === value ? previous : current); setError(err instanceof Error ? err.message : "接话设置保存失败"); }
  }
  async function saveConstraints(value: string) {
    if (!gc || requestRef.current) throw new Error("请等待当前回复完成");
    if (!await db.groupConversations.update(gc.id, { storyConstraints: value })) throw new Error("群聊已删除");
    setConstraints(value);
  }
  async function saveAutoSettings(value: typeof autoSettings) {
    if (!gc) return;
    const previous = autoSettings;
    setAutoSettings(value);
    try {
      if (!await db.groupConversations.update(gc.id, { autoSettings: value })) throw new Error("群聊已删除");
    } catch (err) { setAutoSettings(current => current === value ? previous : current); setError(err instanceof Error ? err.message : "自动设置保存失败"); }
  }
  async function saveGuide(value: StoryGuide) {
    if (!gc) throw new Error("会话尚未加载");
    if (requestRef.current) throw new Error("请等待当前回复完成");
    await saveConversationGuide("groupConversations", gc.id, value);
    setGuide(value); setGc((prev) => prev ? { ...prev, storyGuide: value } : prev);
  }
  const notebook = useMemo(() => {
    const memory: MemorySource[] = [];
    return new Map(messages.map((message) => {
      memory.push(...messageMemorySources([message]));
      return [message.id, [...memory]];
    }));
  }, [messages]);
  async function savePreferences(value: StoryPreferences) {
    if (!gc) return;
    try {
      if (!await db.groupConversations.update(gc.id, { storyPreferences: value })) throw new Error("群聊已被删除，请返回列表");
      setPreferences(value); setError("");
    } catch (err) { setError("创作偏好保存失败：" + (err instanceof Error ? err.message : "请重试")); }
  }

  // ====== 群聊模式：用户说话后所有角色回应 ======
  async function handleChatSend(text: string, automatic = false) {
    if (!gc || !settings || !text.trim()) return;

    selectGroupSpeakers(members, messages, speakers); // Validate before saving the direction.
    const userMsg: GroupMessage = {
      id: uuid(), groupConversationId: gc.id, speakerRoleId: automatic ? "narrator" : "user", role: automatic ? "narrator" : "user",
      ...(automatic ? { autoGenerated: true } : {}),
      content: text.trim(), timestamp: new Date(), storyConstraints: constraints,
    };
    await saveGroupMessage(userMsg);
    setMessages((prev) => [...prev, userMsg]);
    if (!automatic) composer.clearSent(text);

    const stored = await db.groupMessages.where("groupConversationId").equals(gc.id).sortBy("timestamp");
    for (const speaker of selectGroupSpeakers(members, stored, speakers)) {
      requestRef.current?.signal.throwIfAborted();
      await generateChatResponse(gc, speaker);
    }
  }

  async function generateChatResponse(conv: GroupConversation, speaker: Role, replace?: GroupMessage, editedInput?: GroupMessage) {
    if (!settings) return;
    setStreamingContent(""); setSpeakingName(speaker.name);
    try {
      const allMsgs = await db.groupMessages.where("groupConversationId").equals(conv.id).sortBy("timestamp");
      if (replace) assertHistory(allMsgs, historySignature(messages));
      const baseMessages = replace ? allMsgs.slice(0, allMsgs.findIndex(m => m.id === replace.id)) : allMsgs;
      if (editedInput) {
        if (baseMessages.at(-1)?.id !== editedInput.id) throw new Error("原指令已变化，请刷新");
        baseMessages[baseMessages.length - 1] = editedInput;
      }
      const history = buildGroupChatHistory(
        baseMessages,
        speaker, members, settings.contextMessageLimit
      );
      const lastInput = [...baseMessages].reverse().find(m => m.role === "user" || m.role === "narrator");
      const turnConstraints = lastInput?.storyConstraints ?? constraints;
      const entries = await matchConversationLorebook(conv.worldId, lastInput?.content ?? "", baseMessages);
      const recentIds = new Set(selectGroupHistoryMessages(baseMessages, settings.contextMessageLimit).map(message => message.id));
      const recalled = buildMemoryLayers(groupMemorySources(baseMessages, members, "chat", recentIds), lastInput?.content ?? "", memoryNotebook, undefined, speaker.name);
      const state = restoreStoryState(baseMessages, seedStoryState(world, members));
      const trace: ContextTrace = { memoryText: recalled.text, memoryTotal: recalled.totalCount, memoryIncluded: recalled.includedCount,
        loreNames: entries.map(entry => entry.name), constraints: turnConstraints };
      const fullContent = await streamGroupChat({
        speakerRole: { id: speaker.id, name: speaker.name, systemPrompt: speaker.systemPrompt },
        allRoles: members.map((r) => ({ id: r.id, name: r.name, systemPrompt: r.systemPrompt, description: r.description })),
        background: buildStoryMaterial({ ...state, profiles: state.profiles.filter(p => p.id === speaker.id) }, { lorebook: buildLorebookContext(entries) }) + "\n" + recalled.text,
        constraints: turnConstraints, generationMode: settings.generationMode, onUsage: trackTurn(trace),
        contextTokenBudget: settings.contextTokenBudget, onContext: info => { trace.request = info; },
        messages: history, signal: requestRef.current?.signal, apiEndpoint: settings.apiEndpoint, apiKey: settings.apiKey,
        model: settings.model, temperature: settings.temperature, maxTokens: settings.maxTokens, thinkingMode: settings.thinkingMode,
        onChunk: (c) => setStreamingContent(c),
      });
      const msg: GroupMessage = {
        id: replace?.id ?? uuid(), groupConversationId: conv.id, speakerRoleId: speaker.id,
        role: "assistant", content: fullContent, timestamp: replace?.timestamp ?? new Date(), contextTrace: trace,
      };
      requestRef.current?.signal.throwIfAborted();
      await saveGroupMessage(msg, { editedInput, replaceId: replace?.id, expectedHistory: historySignature(allMsgs) });
      setMessages(await db.groupMessages.where("groupConversationId").equals(conv.id).sortBy("timestamp"));
      setStreamingContent("");
    } catch (err) { throw err; }
  }

  // ====== 剧情模式：用户输入旁白，所有角色自动回应 ======
  async function handleStorySend(narratorText: string, retry?: { input: GroupMessage; reply?: GroupMessage; editedInput?: GroupMessage }, automatic = false) {
    if (!gc || !settings || !narratorText.trim()) return;

    const narratorMsg: GroupMessage = retry?.input ?? {
      id: uuid(), groupConversationId: gc.id, speakerRoleId: "narrator", role: "narrator",
      content: narratorText.trim(), timestamp: new Date(), inputMode: automatic ? "story" : inputMode,
      ...(automatic ? { autoGenerated: true } : {}),
      storyEnding: !automatic && inputMode === "story" ? storyEnding.trim() : undefined,
      storyPacing: automatic ? "free" : preferences.pacing ?? "guided",
      storyGuide: guide,
      storyConstraints: constraints,
    };
    const turnMode = narratorMsg.inputMode ?? "story";
    if (!retry) {
      await saveGroupMessage(narratorMsg);
      setMessages((prev) => [...prev, narratorMsg]);
      if (!automatic) {
        composer.clearSent(narratorText, inputMode === "story" ? storyEnding : undefined);
      }
    }
    setStreamingContent("");

    try {
      const allMsgs = await db.groupMessages.where("groupConversationId").equals(gc.id).sortBy("timestamp");
      const inputIndex = allMsgs.findIndex(message => message.id === narratorMsg.id);
      if (retry) assertHistory(allMsgs, historySignature(messages));
      if (inputIndex < 0 || (retry?.reply && allMsgs[inputIndex + 1]?.id !== retry.reply.id) || (retry && !retry.reply && allMsgs.at(-1)?.id !== narratorMsg.id)) throw new Error("本轮记录已变化，请刷新后重试");
      const baseMessages = allMsgs.slice(0, inputIndex);
      const trace: ContextTrace = { memoryText: "", memoryTotal: 0, memoryIncluded: 0, loreNames: [], constraints: narratorMsg.storyConstraints };
      const facts = await effectiveStoryFacts(messageMemorySources(baseMessages), baseMessages,
        restoreStoryState(baseMessages, seedStoryState(world, members)), { ...settings, signal: requestRef.current?.signal, onUsage: trackTurn(trace) }, factCache.current);
      const beforeState = facts.state;
      // 当前指令已通过 narratorInput 注入，避免重复。
      const history = buildStoryHistory(baseMessages, false);

      const loreEntries = await matchConversationLorebook(gc.worldId, narratorText, baseMessages);
      const lorebook = buildLorebookContext(loreEntries);
      const recalled = buildMemoryLayers(facts.sources, narratorText, memoryNotebook);
      trace.memoryText = recalled.text;
      trace.memoryTotal = recalled.totalCount;
      trace.memoryIncluded = recalled.includedCount;
      trace.loreNames = loreEntries.map(e => e.name);
      const result = await generateStoryMode({
        narratorInput: narratorText,
        automatic: narratorMsg.autoGenerated,
        constraints: narratorMsg.storyConstraints,
        state: beforeState,
        guide: narratorMsg.storyGuide,
        settingsContext: storyContinuityContext(baseMessages, beforeState),
        mode: turnMode, preferences: { ...preferences, pacing: narratorMsg.storyPacing ?? preferences.pacing },
        ending: narratorMsg.storyEnding,
        material: buildStoryMaterial(beforeState, { lorebook }),
        memories: recalled.text,
        generationMode: settings.generationMode, onUsage: trackTurn(trace),
        contextTokenBudget: settings.contextTokenBudget, onContext: info => { trace.request ??= info; },
        messages: history.slice(-settings.contextMessageLimit), signal: requestRef.current?.signal, apiEndpoint: settings.apiEndpoint, apiKey: settings.apiKey,
        model: settings.model, temperature: settings.temperature, maxTokens: settings.maxTokens, thinkingMode: settings.thinkingMode,
        onChunk: (c) => setStreamingContent(c),
        onPhase: (phase) => setReviewing(phase === "reviewing"),
      });

      const { content: fullContent, resolved, review } = result;
      const storyFactCuts = turnMode === "settings" && !resolved.warning
        ? await selectStoryFactCuts(narratorText, [...facts.sources.map(s => s.content), ...beforeState.recentEvents], { ...settings, signal: requestRef.current?.signal, onUsage: trackTurn(trace) }) : undefined;
      if (storyFactCuts?.length) resolved.state.recentEvents = resolved.state.recentEvents.map(event => withoutRetiredClauses(event, storyFactCuts)).filter(Boolean);
      const msg: GroupMessage = {
        inputMode: turnMode, storyState: resolved.state,
        storyMemories: resolved.memories,
        storyWarning: resolved.warning,
        storyReview: review,
        truncated: result.truncated, stateRepaired: result.stateRepaired,
        storyFactCuts, storyFactCutsVersion: storyFactCuts ? 1 : undefined,
        contextTrace: trace,
        id: retry?.reply?.id ?? uuid(), groupConversationId: gc.id, speakerRoleId: "all",
        role: "assistant", content: fullContent, timestamp: retry?.reply?.timestamp ?? new Date(),
      };
      requestRef.current?.signal.throwIfAborted();
      await saveGroupMessage(msg, { editedInput: retry?.editedInput, replaceId: retry?.reply?.id, expectedHistory: historySignature(allMsgs) });
      setMessages(await db.groupMessages.where("groupConversationId").equals(gc.id).sortBy("timestamp"));
      setStreamingContent("");
      return msg;
    } catch (err) { throw err; }
  }

  async function handleSend(retryFailed = false) {
    const last = messages.at(-1);
    const prior = messages.at(-2);
    const retry = retryFailed && last && isUnconfirmedStoryReply(last) && prior?.role === "narrator" ? { input: prior, reply: last } : undefined;
    if (retryFailed && !retry) return;
    if (!retry && gc?.mode === "story" && needsStoryDecision(last)) { setError("请先修复、重试或跳过上一轮正文"); return; }
    if ((!retry && !input.trim()) || requestRef.current || !settings || !gc) return;
    if (!members.length) { setError("群聊已没有可用角色，请返回列表创建包含现有角色的群聊。"); return; }
    const controller = new AbortController();
    requestRef.current = controller;
    setIsLoading(true);
    setError(""); setNotice(""); setStreamingContent("");
    try {
      if (gc.mode === "story") await handleStorySend(retry?.input.content ?? input, retry);
      else await handleChatSend(input);
    } catch (err) {
      if (controller.signal.aborted) setNotice("已停止生成。已完成的回复已保存；未完成内容仅在当前页面保留，不会写入剧情状态和记忆。");
      else setError("生成失败：" + (err instanceof Error ? err.message : "未知错误") + "。未完成内容未保存。");
    } finally {
      setReviewing(false);
      requestRef.current = null;
      setIsLoading(false);
    }
  }

  async function handleAutoDialogue(roundLimit = autoSettings.roundLimit) {
    if (!gc || !settings || requestRef.current || (gc.mode === "story" && inputMode !== "story")) return;
    if (!members.length) { setError("群聊已没有可用角色，请返回列表添加角色。"); return; }
    const controller = new AbortController();
    requestRef.current = controller; autoRef.current = true;
    pauseRef.current = false; setPausePending(false);
    setAutoRunning(true); setAutoRounds(0); setIsLoading(true);
    setError(""); setNotice(""); setStreamingContent("");
    limitAutoRun(controller.signal, autoSettings.tokenLimit);
    let firstDirection = input.trim();
    let completed = 0;
    try {
      while (!controller.signal.aborted) {
        const stored = await db.groupMessages.where("groupConversationId").equals(gc.id).sortBy("timestamp");
        controller.signal.throwIfAborted();
        const automatic = !firstDirection;
        const pending = automatic && (stored.at(-1)?.role === "narrator" || stored.at(-1)?.role === "user") ? stored.at(-1) : undefined;
        const instruction = firstDirection || pending?.content || autoDialogueInstruction(stored);
        if (gc.mode === "story") {
          if (needsStoryDecision(stored.at(-1))) throw new Error("上一轮回复尚未确认，请先修复、重试或跳过本轮。");
          const reply = await handleStorySend(instruction, pending ? { input: pending } : undefined, automatic);
          if (!reply || isUnconfirmedStoryReply(reply)) throw new Error("本轮回复未通过状态确认，自动对话已暂停，可重试或补充旁白。");
          if (!hasStoryProgress(reply)) { setNotice("已暂停自动对话：本轮没有新的剧情变化，可以补充旁白后继续。"); break; }
        } else if (pending) {
          for (const speaker of selectGroupSpeakers(members, stored, speakers)) { controller.signal.throwIfAborted(); await generateChatResponse(gc, speaker); }
        } else await handleChatSend(instruction, automatic);
        firstDirection = "";
        completed++; setAutoRounds(completed);
        if (pauseRef.current || (roundLimit > 0 && completed >= roundLimit)) {
          setNotice(pauseRef.current ? "本轮已说完，自动对话已暂停。草稿已保留，可以发送新的旁白。" : `已完成 ${completed} 轮，自动对话已暂停。`);
          break;
        }
        const gap = new AbortController(); gapRef.current = gap;
        const abortGap = () => gap.abort();
        controller.signal.addEventListener("abort", abortGap, { once: true });
        try { await waitForAutoTurn(gap.signal, autoSettings.delayMs); }
        catch (err) { if (!pauseRef.current) throw err; }
        finally { controller.signal.removeEventListener("abort", abortGap); gapRef.current = null; }
        if (pauseRef.current) { setNotice("自动对话已暂停，可以发送新的旁白。"); break; }
      }
    } catch (err) {
      if (controller.signal.aborted) setNotice("已停止自动对话。已完成的回复已保存；现在可以输入旁白引导走向，再开始自动对话。");
      else setError("自动对话已暂停：" + (err instanceof Error ? err.message : "生成失败，请重试"));
    } finally {
      autoRef.current = false; requestRef.current = null;
      setPausePending(false);
      setAutoRunning(false); setIsLoading(false); setReviewing(false);
    }
  }

  async function handleRegenerate(message: GroupMessage, editedInput?: GroupMessage) {
    if (!gc || !settings || requestRef.current) return;
    const controller = new AbortController(); requestRef.current = controller;
    setIsLoading(true); setError(""); setNotice(""); setStreamingContent("");
    try {
      if (gc.mode === "story") {
        const index = messages.findIndex(row => row.id === message.id);
        const input = editedInput ?? (message.role === "narrator" ? message : messages[index - 1]);
        if (input?.role !== "narrator") throw new Error("这条开场回复没有对应指令，可先删除后重新输入");
        await handleStorySend(input.content, { input, editedInput, reply: message.role === "assistant" ? message : undefined });
      } else if (message.role === "assistant") {
        const speaker = members.find(member => member.id === message.speakerRoleId);
        if (!speaker) throw new Error("该角色已移除，不能重新生成");
        await generateChatResponse(gc, speaker, message, editedInput);
      } else {
        assertHistory(await db.groupMessages.where("groupConversationId").equals(gc.id).sortBy("timestamp"), historySignature(messages));
        for (const speaker of selectGroupSpeakers(members, messages, speakers)) { controller.signal.throwIfAborted(); await generateChatResponse(gc, speaker); }
      }
    } catch (err) {
      if (controller.signal.aborted) setNotice("已停止，原回复和后续记录已保留。");
      else setError("重新生成失败：" + (err instanceof Error ? err.message : "请重试") + "。原记录已保留。");
    } finally { requestRef.current = null; setIsLoading(false); setReviewing(false); setStreamingContent(""); }
  }

  async function handleSkip() {
    const reply = messages.at(-1);
    if (!gc || !reply || requestRef.current || !needsStoryDecision(reply)) return;
    try {
      await skipStoryReply("group", gc.id, reply.id, historySignature(messages));
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "跳过本轮失败"); }
  }

  async function handleRepairState() {
    const reply = messages.at(-1); const instruction = messages.at(-2);
    if (!gc || !settings || !reply || !instruction || requestRef.current || !canRepairStoryState(reply)) return;
    const controller = new AbortController(); requestRef.current = controller; setIsLoading(true); setError(""); setNotice("");
    try {
      const previous = restoreStoryState(messages.slice(0, -1), seedStoryState(world, members));
      const contextTrace: ContextTrace = reply.contextTrace ? structuredClone(reply.contextTrace) :
        { memoryText: "", memoryTotal: 0, memoryIncluded: 0, loreNames: [] };
      const result = await repairStoryState(reply.content, { ...settings, signal: controller.signal, previous, preferences,
        onUsage: trackTurn(contextTrace),
        instruction: instruction.content, ending: instruction.storyEnding, constraints: instruction.storyConstraints });
      controller.signal.throwIfAborted();
      await saveGroupMessage({ ...reply, content: result.content, storyState: result.resolved.state, storyMemories: result.resolved.memories,
        contextTrace, storyWarning: undefined, stateRepaired: true }, { replaceId: reply.id, expectedHistory: historySignature(messages) });
      await load(); setNotice("状态已修复，正文保持原样；修复前的记录可在旧版本中查看。");
    } catch (err) { setError(controller.signal.aborted ? "已停止修复，原记录保留。" : (err instanceof Error ? err.message : "状态修复失败")); }
    finally { requestRef.current = null; setIsLoading(false); }
  }

  async function handleBranch(message: GroupMessage) {
    if (!gc || requestRef.current) return;
    try {
      const id = await branchGroupConversation(gc.id, message.id, historySignature(messages));
      router.push("/group-chat/" + id);
    } catch (err) { setError(err instanceof Error ? err.message : "创建分支失败"); }
  }
  useReadingAnchor(messages);
  function messageActions(message: GroupMessage, index: number) {
    return <MessageActions disabled={isLoading} laterCount={messages.length - index - 1}
      favorite={<FavoriteButton row={message} disabled={isLoading} onChange={favorite => setMessages(rows => rows.map(row => row.id === message.id ? { ...row, favorite } : row))} />}
      edit={!message.autoGenerated && (message.role === "narrator" || message.role === "user") && messages[index+1]?.role === "assistant"
        ? { text: message.content, submit: content => handleRegenerate(messages[index+1], { ...message, content }) } : undefined}
      onBranch={message.role === "assistant" ? () => handleBranch(message) : undefined}
      onRegenerate={message.role === "assistant" && (gc?.mode !== "story" || messages[index - 1]?.role === "narrator") ? () => handleRegenerate(message) : undefined}
      onDelete={() => { if (!requestRef.current) openDeletion({ kind: "groupMessage", id: message.id, label: "这条消息及后续内容" }, async () => { setStreamingContent(""); await load(); }); }} />;
  }

  if (loadError) return <div role="alert" className="m-6 space-y-3"><p>{loadError}</p><button className="text-blue-600" onClick={() => { void load().catch(error => setLoadError(error.message)); }}>重新加载会话</button></div>;
  if (!gc || loadedId !== groupConvId) return <div className="flex-1 flex items-center justify-center text-gray-400">加载中...</div>;

  const isStory = gc.mode === "story";
  const lastReply = messages.at(-1);
  const canRetry = isStory && lastReply && needsStoryDecision(lastReply) && messages.at(-2)?.role === "narrator";

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/group-chat" className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg text-gray-500">
            <ArrowLeft size={16} />
          </Link>
          {isStory ? <BookOpen size={16} className="text-purple-500" /> : <MessageCircle size={16} className="text-blue-500" />}
          <div className="min-w-0">
            <div className="truncate font-medium text-sm text-gray-900 dark:text-gray-100" title={gc.title}>{gc.title}</div>
            <div className="text-xs text-gray-400">{isStory ? "剧情模式" : "群聊模式"} · {members.length} 个角色 · 你：场外剧情编排者</div>
          </div>
        </div>
      </div>

      {gc.branchOf && <Link href={"/group-chat/" + gc.branchOf} className="px-4 py-1 text-xs text-blue-600 dark:text-blue-400">返回原剧情线</Link>}
      <MemoryWorkbench onCut={isStory ? load : undefined} messages={messages} memories={groupMemorySources(messages, members, gc.mode)} value={memoryNotebook} onSave={saveMemoryNotebook} disabled={isLoading} />
      <HistoryVersions kind="group" id={gc.id} messages={messages} disabled={isLoading} onRestored={load} />
      <div role="region" aria-label="对话正文" className="flex-1 min-h-0 overflow-y-auto px-3 py-5 sm:px-5 space-y-5">
        {messages.map((msg, index) => {
          const speaker = members.find((r) => r.id === msg.speakerRoleId);
          const isNarrator = msg.role === "narrator";
          const isUser = msg.role === "user";

          // 旁白居中显示
          if (isNarrator) {
            return (
              <div key={msg.id} id={"passage-" + encodeURIComponent(msg.id)} className="conversation-row flex justify-end">
                <div className="bg-purple-50 dark:bg-purple-950/30 border border-purple-200/50 dark:border-purple-800/30 rounded-lg px-4 py-2 max-w-[80%]">
                  <div className="flex items-center gap-1.5 text-xs text-purple-600 dark:text-purple-400 mb-1">
                    <BookOpen size={10} /> {msg.autoGenerated ? "自动续聊" : msg.inputMode === "query" ? "询问／假设" : msg.inputMode === "settings" ? "修改设定" : "剧情指令"}
                  </div>
                  <div className="text-sm text-purple-800 dark:text-purple-200">{msg.autoGenerated ? "角色继续当前对话" : msg.content}</div>
                  {messageActions(msg, index)}
                  {msg.storyEnding && <p className="mt-1 text-xs text-purple-600 dark:text-purple-400">结束条件：{msg.storyEnding}</p>}
                </div>
              </div>
            );
          }

          // 剧情模式的回复：用 StructuredMessage 渲染
          if (isStory && msg.role === "assistant") {
            return (
              <div key={msg.id} id={"passage-" + encodeURIComponent(msg.id)} className="conversation-row flex gap-3">
                <div className="hidden shrink-0 pt-1 sm:block">
                  <div className="w-8 h-8 rounded-full bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center">
                    <BookOpen size={14} className="text-purple-500" />
                  </div>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs text-purple-500 dark:text-purple-400 mb-1 font-medium">剧情叙述</div>
                  <div className="bg-white dark:bg-gray-800 rounded-2xl rounded-bl-md px-4 py-3 border border-gray-200 dark:border-gray-700 shadow-sm">
                    {msg.storyState || isStoryResponse(msg.content) ? (
                      <StoryMessage content={msg.content} snapshot={msg.storyState} memories={notebook.get(msg.id)} warning={msg.storySkipped ? "已跳过本轮正文，后续从上次确认的位置继续。" : msg.storyWarning} review={msg.storyReview} />
                    ) : (
                      <StructuredMessage content={msg.content} />
                    )}
                  </div>
                  {messageActions(msg, index)}
                  <StateChanges before={previousStates.get(msg.id)} after={msg.storyState} unconfirmed={!!msg.storyWarning} />
                  {msg.stateRepaired && <p className="mt-1 text-xs text-gray-500">状态单独修复 · 正文未改动</p>}
                  <ContextDetails trace={msg.contextTrace} />
                </div>
              </div>
            );
          }

          // 群聊模式的消息
          return (
            <div key={msg.id} id={"passage-" + encodeURIComponent(msg.id)} className={`conversation-row flex gap-3 ${isUser ? "flex-row-reverse" : ""}`}>
              <div className="shrink-0 pt-1">
                {isUser ? <UserAvatarSvg size={32} /> : <RoleAvatar color={speaker?.avatar || "#6b7280"} name={speaker?.name || "AI"} size={32} />}
              </div>
              <div className={`max-w-[75%] ${isUser ? "text-right" : ""}`}>
                <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">{isUser ? "剧情指令（你）" : speaker?.name ?? "已移除角色"}</div>
                <div className={`inline-block px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${isUser ? "bg-blue-500 text-white rounded-br-md" : "bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-bl-md border border-gray-200 dark:border-gray-700 shadow-sm"}`}>
                  <div className="prose prose-sm dark:prose-invert max-w-none prose-p:my-1">
                    {msg.content}
                  </div>
                </div>
                {messageActions(msg, index)}
                <ContextDetails trace={msg.contextTrace} />
              </div>
            </div>
          );
        })}

        {/* 流式输出 */}
        {streamingContent && (
          <div className="conversation-row flex gap-3">
            <div className={`shrink-0 pt-1 ${isStory ? "hidden sm:block" : ""}`}>
              {isStory ? (
                <div className="w-8 h-8 rounded-full bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center">
                  <BookOpen size={14} className="text-purple-500" />
                </div>
              ) : (
                <RoleAvatar color="#6b7280" name="AI" size={32} />
              )}
            </div>
            <div className="flex-1 min-w-0">
              {isStory ? <div className="text-xs text-purple-500 dark:text-purple-400 mb-1 font-medium">剧情叙述</div> : <div className="mb-1 text-xs text-gray-500">{speakingName} · 正在接话</div>}
              <div className="bg-white dark:bg-gray-800 rounded-2xl rounded-bl-md px-4 py-3 border border-gray-200 dark:border-gray-700 shadow-sm">
                {isStory ? (
                  <StoryMessage content={streamingContent} snapshot={currentState} pending memories={notebook.get(messages[messages.length - 1]?.id)} />
                ) : (
                  <StructuredMessage content={streamingContent} />
                )}
                {isLoading && <span className="inline-block w-1.5 h-4 bg-gray-400 dark:bg-gray-500 animate-pulse ml-0.5 align-middle" />}
                {!isLoading && <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">未完成内容 · 未保存，离开页面或再次发送后清除</p>}
              </div>
            </div>
          </div>
        )}
      </div>

      {isStory && needsStoryDecision(messages.at(-1)) && <div role="status" className="flex items-center justify-between gap-3 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
        <span>上一轮正文尚未计入剧情。可以修复或重新生成，也可以从上次确认的位置继续。</span>
        <button type="button" disabled={isLoading} onClick={handleSkip} className="shrink-0 underline">跳过本轮</button>
      </div>}
      {reviewing && <p role="status" className="px-4 py-2 text-sm text-blue-600 dark:text-blue-400">正在核对剧情与人物状态，完成后保存…</p>}
      {lastReply && (lastReply.role === "narrator" || lastReply.role === "user") && <button type="button" disabled={isLoading} onClick={() => handleRegenerate(lastReply)} className="mx-4 my-2 self-start rounded-lg border border-blue-500 px-3 py-1.5 text-sm text-blue-600 dark:text-blue-400 disabled:opacity-50">重新生成回复</button>}
      {lastReply && !lastReply.storySkipped && canRepairStoryState(lastReply) && <button type="button" disabled={isLoading} onClick={handleRepairState} className="mx-4 my-1 self-start rounded-lg border border-blue-500 px-3 py-1.5 text-sm text-blue-600 disabled:opacity-50 dark:text-blue-400">仅修复状态</button>}
      {canRetry && <button type="button" disabled={isLoading} onClick={() => handleSend(true)} className="mx-4 my-2 self-start rounded-lg border border-blue-500 px-3 py-1.5 text-sm text-blue-600 dark:text-blue-400 disabled:opacity-50">重试本轮</button>}
      <ConversationDock key={groupConvId} settingsTitle={isStory ? "剧情设置" : "对话设置"}
        modes={isStory ? <StoryModeSwitch mode={inputMode} onModeChange={setInputMode} disabled={isLoading} /> : <span className="text-xs text-gray-500">你负责旁白，角色自动接话</span>}
        actions={reading => autoRunning ? <>
          <button type="button" onClick={pauseAfterRound} disabled={pausePending} className="rounded-lg border border-blue-300 px-2.5 py-2 text-xs text-blue-600 disabled:opacity-50 dark:border-blue-800 dark:text-blue-400">{pausePending ? "说完本轮后暂停…" : "说完本轮再暂停"}</button>
          <button type="button" onClick={() => requestRef.current?.abort()} className="rounded-lg bg-red-600 px-2.5 py-2 text-xs text-white">停止自动对话</button>
        </> : reading && isLoading ? <button type="button" onClick={() => requestRef.current?.abort()} className="rounded-lg bg-red-600 px-2.5 py-2 text-xs text-white">停止生成</button> : <button type="button" onClick={() => handleAutoDialogue()} disabled={isLoading || !members.length || (isStory && inputMode !== "story")} className="rounded-lg bg-blue-600 px-2.5 py-2 text-xs text-white disabled:opacity-40">{input.trim() ? "发送旁白并自动对话" : "开始自动对话"}</button>}
        summary={[isStory ? (inputMode === "query" ? "询问／假设，不改变剧情" : inputMode === "settings" ? "修改设定，不续写剧情" : `${preferences.pacing === 'free' ? '自由续写' : '跟随指令'} · 正文约 ${preferences.minWords}–${preferences.maxWords} 字`) : "场外旁白", constraints ? "持续约束生效" : "", isStory && storyEnding.trim() ? "本轮边界已设" : ""].filter(Boolean).join(" · ")}
        feedback={<>
          {autoRunning && <p className="mt-1 text-blue-600 dark:text-blue-400">自动对话中 · 已完成 {autoRounds} 轮{pausePending ? " · 本轮说完后暂停" : ""}</p>}
          {error && <p role="alert" className="mt-1 text-red-600 dark:text-red-400">{error}</p>}
          {notice && <p role="status" className="mt-1 text-gray-500 dark:text-gray-400">{notice}</p>}
        </>}
        settings={closeSettings => <>
          <p className="text-xs leading-6 text-gray-500 dark:text-gray-400">{isStory && inputMode !== "story" ? "切回“推进剧情”即可自动对话。" : "输入新旁白会在本轮说完后暂停；“停止自动对话”立即中断。离开页面或切到后台也会停止。"}</p>
      <details className="shrink-0 px-4 py-1 text-xs text-gray-500 dark:text-gray-400">
        <summary className="cursor-pointer">自动对话设置 · {autoSettings.roundLimit || "不限"} 轮 / 间隔 {autoSettings.delayMs / 1000} 秒</summary>
        <div className="flex flex-wrap items-center gap-3 py-2">
          <label>本次 Token 预算 <select aria-label="自动对话 Token 预算" value={autoSettings.tokenLimit ?? 0} disabled={isLoading}
            onChange={e => saveAutoSettings({ ...autoSettings, tokenLimit: Number(e.target.value) })} className="rounded border bg-white p-1 dark:bg-gray-800">
            {[0, 10000, 30000, 50000, 100000].map(n => <option key={n} value={n}>{n || "不限"}</option>)}
          </select></label>
          <label>自动轮数 <select aria-label="自动轮数" value={autoSettings.roundLimit} disabled={isLoading} onChange={e => saveAutoSettings({ ...autoSettings, roundLimit: Number(e.target.value) })} className="rounded border bg-white p-1 dark:bg-gray-800">
            {[1, 3, 5, 10, 0].map(n => <option key={n} value={n}>{n || "不限"}</option>)}
          </select></label>
          <label>轮间停顿 <select aria-label="轮间停顿" value={autoSettings.delayMs} disabled={isLoading} onChange={e => saveAutoSettings({ ...autoSettings, delayMs: Number(e.target.value) })} className="rounded border bg-white p-1 dark:bg-gray-800">
            {[500, 1500, 3000, 5000].map(n => <option key={n} value={n}>{n / 1000} 秒</option>)}
          </select></label>
          <button type="button" disabled={isLoading || (isStory && inputMode !== "story")} onClick={() => {closeSettings();void handleAutoDialogue(1);}} className="text-blue-600 disabled:opacity-40 dark:text-blue-400">只继续一轮</button>
        </div>
      </details>
      {!isStory && <details className="shrink-0 px-4 py-1 text-xs text-gray-500 dark:text-gray-400">
        <summary className="cursor-pointer">接话设置 · {speakers.mode === "natural" ? "自然接话" : speakers.mode === "manual" ? "指定角色" : "依次发言"}</summary>
        <div className="flex flex-wrap items-center gap-3 py-2">
          <label>接话方式 <select aria-label="接话方式" value={speakers.mode} disabled={isLoading} onChange={e => saveSpeakers({ ...speakers, mode: e.target.value as SpeakerSettings["mode"] })} className="rounded border bg-white p-1 dark:bg-gray-800">
            <option value="natural">自然接话（每轮一人）</option><option value="ordered">依次发言（所有启用角色）</option><option value="manual">指定角色</option>
          </select></label>
          {speakers.mode === "manual" && <label>指定发言角色 <select aria-label="指定发言角色" value={speakers.speakerRoleId ?? ""} disabled={isLoading} onChange={e => saveSpeakers({ ...speakers, speakerRoleId: e.target.value })} className="rounded border bg-white p-1 dark:bg-gray-800">
            <option value="">请选择</option>{members.filter(m => !speakers.mutedRoleIds.includes(m.id)).map(m => <option value={m.id} key={m.id}>{m.name}</option>)}
          </select></label>}
          {members.map(member => <label key={member.id} className="flex items-center gap-1"><input type="checkbox" disabled={isLoading} checked={!speakers.mutedRoleIds.includes(member.id)}
            onChange={e => saveSpeakers({ ...speakers, mutedRoleIds: e.target.checked ? speakers.mutedRoleIds.filter(id => id !== member.id) : [...speakers.mutedRoleIds, member.id] })} />{member.name}可发言</label>)}
        </div>
        <p className="pb-1">自然接话优先选择被点名的角色，否则由上一位的下一位接话。暂停发言不会删除角色或历史。</p>
      </details>}
      <UsageSummary />
      {isStory && <StoryGuideEditor key={groupConvId} value={guide} onSave={saveGuide} disabled={isLoading} />}
      {isStory && <StoryControls hideMode mode={inputMode} onModeChange={setInputMode} preferences={preferences} onPreferencesChange={savePreferences} disabled={isLoading} />}
          <PersistentConstraints value={constraints} onSave={saveConstraints} disabled={isLoading} />
          {isStory && <StoryBoundary input={input} mode={inputMode} ending={storyEnding} onChange={setStoryEnding} disabled={isLoading} />}
        </>}>
        <MessageComposer draftStatus={<DraftStatus ready={composer.ready} status={composer.status} error={composer.error} onRetry={composer.retry} />} value={input} onChange={text => { if (autoRef.current) pauseAfterRound(); setInput(text); }} onSend={() => handleSend()} disabled={!composer.ready || (isLoading && !autoRunning)} busy={isLoading}
          onStop={() => requestRef.current?.abort()} label="群聊消息" sendLabel="发送群聊消息"
          placeholder={isStory ? (inputMode === "query" ? "询问已知事实或讨论假设，不改变当前剧情…" : inputMode === "settings" ? "说明需要修改的设定，本轮不推进剧情…" : "描述接下来发生的事，或直接输入剧情指令…") : "描述角色们接下来聊什么，或指定某个角色的发言…"} />
      </ConversationDock>
    </div>
  );
}

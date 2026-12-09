import { validMemoryNotebook } from "./memory-layers";
import type { ExportData } from "./types";
import { validStoryReview } from "./story-review-types";
import { validStoryGuide } from "./story-guide";
import { validStoryState, validStoryDelta, validStoryPreferences, validCharacterFields } from "./story-state";

export const backupTables = ["worlds", "roles", "conversations", "messages", "lorebookEntries", "scenarios", "groupConversations", "groupMessages", "summaryRecords", "roleMemories", "ttsConfigs", "novels", "novelChapters"] as const;

// Validate before opening a transaction; JSON dates must become IndexedDB Date keys again.
const fields: Record<typeof backupTables[number], Record<string, string>> = {
  worlds: { name: "string", description: "string", coverEmoji: "string" },
  roles: { worldId: "string", name: "string", avatar: "string", systemPrompt: "string", description: "string", tags: "strings" },
  conversations: { roleId: "string", worldId: "string", title: "string", scenarioId: "nullable", branchOf: "nullable" },
  messages: { conversationId: "string", role: "system|user|assistant", content: "string" },
  lorebookEntries: { worldId: "string", name: "string", keywords: "strings", content: "string", priority: "number", enabled: "boolean", constant: "boolean" },
  scenarios: { worldId: "string", roleId: "string", name: "string", description: "string", firstMessage: "string", scenarioContext: "string" },
  groupConversations: { worldId: "string", title: "string", mode: "chat|story", memberRoleIds: "strings", currentTurnIndex: "number" },
  groupMessages: { groupConversationId: "string", speakerRoleId: "string", role: "user|assistant|narrator", content: "string" },
  summaryRecords: { conversationId: "string", summary: "string", originalMessageIds: "strings", tokenCount: "number" },
  roleMemories: { roleId: "string", worldId: "string", type: "fact|event|relationship|preference|summary", content: "string", importance: "number", conversationId: "string" },
  ttsConfigs: { roleId: "string", enabled: "boolean", voice: "string", rate: "number", pitch: "number" },
  novels: { title: "string", setting: "string", outline: "string", characters: "string", targetChapters: "number", targetWordsPerChapter: "number" },
  novelChapters: { novelId: "string", chapterNumber: "number", title: "string", content: "string", wordCount: "number" },
};

export function normalizeBackup(input: unknown): ExportData {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("备份必须是 JSON 对象");
  const raw = input as Record<string, unknown>;
  if (raw.version !== "1.0") throw new Error("不支持的备份版本");
  if (!backupTables.some((name) => Array.isArray(raw[name]))) throw new Error("备份中没有数据表");
  const result: Record<string, unknown> = { version: "1.0", exportedAt: raw.exportedAt ?? new Date().toISOString() };
  for (const name of backupTables) {
    const rows = raw[name] ?? [];
    if (!Array.isArray(rows)) throw new Error(`${name} 必须是数组`);
    const ids = new Set<string>();
    result[name] = rows.map((value, index) => {
      const fail = (field: string): never => { throw new Error(`${name} 第 ${index + 1} 条记录的 ${field} 无效`); };
      if (!value || typeof value !== "object" || Array.isArray(value)) fail("记录");
      const row = { ...value } as Record<string, unknown>;
      if (typeof row.id !== "string" || !row.id || ids.has(row.id)) fail("id（缺失或重复）");
      ids.add(row.id as string);
      for (const [field, kind] of Object.entries(fields[name])) {
        const v = row[field];
        const valid = kind === "strings" ? Array.isArray(v) && v.every((item) => typeof item === "string")
          : kind === "nullable" ? v === null || typeof v === "string"
          : kind.includes("|") ? typeof v === "string" && kind.split("|").includes(v)
          : typeof v === kind && (kind !== "number" || Number.isFinite(v));
        if (!valid) fail(field);
      }
      const dates = name === "ttsConfigs" ? [] : name === "messages" || name === "groupMessages" ? ["timestamp"]
        : name === "summaryRecords" || name === "roleMemories" ? ["createdAt"] : ["createdAt", "updatedAt"];
      for (const field of dates) {
        const v = row[field];
        if (!(typeof v === "string" || typeof v === "number" || v instanceof Date)) fail(field);
        const date = new Date(v as string);
        if (!Number.isFinite(date.getTime())) fail(field);
        row[field] = date;
      }
      if (name === "novels") {
        const draft = (row.composerDraft as Partial<import("./types").ComposerDraft> | undefined)?.chapter;
        if (draft !== undefined && (!draft || typeof draft.content !== "string" || typeof draft.direction !== "string" ||
          typeof draft.basis !== "string" || !Number.isSafeInteger(draft.number) || !Number.isSafeInteger(draft.omitted) ||
          !Array.isArray(draft.loreNames) || draft.loreNames.some(name => typeof name !== "string"))) fail("composerDraft");
        if (row.worldId !== undefined && typeof row.worldId !== "string") fail("worldId");
        if (row.roleIds !== undefined && (!Array.isArray(row.roleIds) || !row.roleIds.every((id) => typeof id === "string"))) fail("roleIds");
      }
      if (["roles", "conversations", "groupConversations"].includes(name) && row.memoryNotebook !== undefined && !validMemoryNotebook(row.memoryNotebook)) fail("memoryNotebook");
      if ((name === "conversations" || name === "groupConversations") && row.historyVersions !== undefined) {
        if (!Array.isArray(row.historyVersions)) fail("historyVersions");
        const versionIds = new Set<string>();
        row.historyVersions = (row.historyVersions as unknown[]).map(value => {
          const v = value as Record<string, unknown> | null;
          if (!v || typeof v.id !== "string" || !v.id || versionIds.has(v.id) || typeof v.label !== "string" || typeof v.createdAt !== "string" || !Number.isFinite(+new Date(v.createdAt)) || !Array.isArray(v.messages)) fail("historyVersions");
          const version = v!;
          versionIds.add(version.id as string);
          const nested = normalizeBackup({ version: "1.0", [name === "conversations" ? "messages" : "groupMessages"]: version.messages,
            roleMemories: version.memories ?? [], summaryRecords: version.summaries ?? [] });
          const rows = name === "conversations" ? nested.messages : nested.groupMessages;
          if (rows.some(m => ("conversationId" in m ? m.conversationId : m.groupConversationId) !== row.id) ||
            nested.roleMemories?.some(m => m.conversationId !== row.id) || nested.summaryRecords?.some(s => s.conversationId !== row.id)) fail("historyVersions.owner");
          if (version.memoryNotebook !== undefined && !validMemoryNotebook(version.memoryNotebook)) fail("historyVersions.memoryNotebook");
          if (version.storyGuide !== undefined && !validStoryGuide(version.storyGuide)) fail("historyVersions.storyGuide");
          if (version.storyPreferences !== undefined && !validStoryPreferences(version.storyPreferences)) fail("historyVersions.storyPreferences");
          if (version.storyConstraints !== undefined && typeof version.storyConstraints !== "string") fail("historyVersions.storyConstraints");
          return { ...version, messages: rows, memories: nested.roleMemories, summaries: nested.summaryRecords };
        });
      }
      if (name === "groupConversations" && row.branchOf !== undefined && row.branchOf !== null && typeof row.branchOf !== "string") fail("branchOf");
      if ((name === "conversations" || name === "groupConversations") && row.storyPreferences !== undefined && !validStoryPreferences(row.storyPreferences)) fail("storyPreferences");
      if (["worlds", "conversations", "groupConversations", "messages", "groupMessages"].includes(name) && row.storyGuide !== undefined && !validStoryGuide(row.storyGuide)) fail("storyGuide");
      if (name === "groupConversations" && row.speakerSettings !== undefined) {
        const speaker = row.speakerSettings as Record<string, unknown> | null;
        if (!speaker || !["ordered", "natural", "manual"].includes(speaker.mode as string) || !Array.isArray(speaker.mutedRoleIds) || !speaker.mutedRoleIds.every(id => typeof id === "string") || (speaker.speakerRoleId !== undefined && typeof speaker.speakerRoleId !== "string")) fail("speakerSettings");
      }
      if ((name === "messages" || name === "groupMessages") && row.contextTrace !== undefined) {
        const trace = row.contextTrace as Record<string, unknown> | null;
        if (!trace || typeof trace.memoryText !== "string" || !Array.isArray(trace.loreNames) || !trace.loreNames.every(n => typeof n === "string") || typeof trace.memoryTotal !== "number" || typeof trace.memoryIncluded !== "number" || (trace.constraints !== undefined && typeof trace.constraints !== "string")) fail("contextTrace");
        if (trace && trace.request !== undefined) { const r = trace.request as Record<string, unknown>; if (!r || !["estimatedTokens", "budget", "omittedMessages"].every(k => typeof r[k] === "number" && Number.isFinite(r[k]) && (r[k] as number) >= 0)) fail("contextTrace.request"); }
      }
      if (name === "groupMessages" && row.autoGenerated !== undefined && typeof row.autoGenerated !== "boolean") fail("autoGenerated");
      if (["roles", "conversations", "groupConversations", "messages", "groupMessages"].includes(name) && row.storyConstraints !== undefined && typeof row.storyConstraints !== "string") fail("storyConstraints");
      if (["novels", "roles", "conversations", "groupConversations"].includes(name) && row.composerDraft !== undefined) {
        const draft = row.composerDraft as Record<string, unknown> | null;
        if (!draft || typeof draft.text !== "string" || typeof draft.ending !== "string") fail("composerDraft");
      }
      if (name === "groupConversations" && row.autoSettings !== undefined) {
        const auto = row.autoSettings as Record<string, unknown> | null;
        if (!auto || (auto.tokenLimit !== undefined && ![0, 10000, 30000, 50000, 100000].includes(auto.tokenLimit as number)) || ![0, 1, 3, 5, 10].includes(auto.roundLimit as number) || ![500, 1500, 3000, 5000].includes(auto.delayMs as number)) fail("autoSettings");
      }
      if (name === "roles" && row.initialState !== undefined && !validCharacterFields(row.initialState)) fail("initialState");
      if (name === "messages" || name === "groupMessages") {
        for (const flag of ["truncated", "stateRepaired"]) if (row[flag] !== undefined && typeof row[flag] !== "boolean") fail(flag);
        if (row.inputMode !== undefined && row.inputMode !== "story" && row.inputMode !== "settings" && row.inputMode !== "query") fail("inputMode");
        if (row.storyEnding !== undefined && typeof row.storyEnding !== "string") fail("storyEnding");
        if (row.storyPacing !== undefined && row.storyPacing !== "guided" && row.storyPacing !== "free") fail("storyPacing");
        if (row.storyState !== undefined && !validStoryState(row.storyState)) fail("storyState");
        if (row.storyWarning !== undefined && typeof row.storyWarning !== "string") fail("storyWarning");
        if (row.storyReview !== undefined && !validStoryReview(row.storyReview)) fail("storyReview");
        if (row.storyMemories !== undefined && !validStoryDelta({ version: 1, memories: row.storyMemories })) fail("storyMemories");
      }
      if (name === "roleMemories" && row.sourceMessageId !== undefined && typeof row.sourceMessageId !== "string") fail("sourceMessageId");
      if (name === "roleMemories" && row.sourceOrder !== undefined && (!Number.isInteger(row.sourceOrder) || (row.sourceOrder as number) < 0)) fail("sourceOrder");
      return row;
    });
  }
  return result as unknown as ExportData;
}

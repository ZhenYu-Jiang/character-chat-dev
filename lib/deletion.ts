import { db, withDataTransaction } from "./data-store";
import { messageTail, removedMemoryPredicate } from "./message-history";
import { backupTables } from "./backup";
import type { ExportData } from "./types";

type DataTable = typeof backupTables[number];
type Snapshot = { [K in DataTable]: NonNullable<ExportData[K]> };
export type DeletionKind = "world" | "role" | "conversation" | "group" | "novel" | "scenario" | "lorebook" | "chapter" | "memory" | "roleMemories" | "orphans" | "message" | "groupMessage";
export interface DeletionRequest { kind: DeletionKind; id: string; label: string; deleteNovels?: boolean }
export interface DeletionCount { table: DataTable; label: string; count: number }
export interface DeletionPreview {
  counts: DeletionCount[];
  total: number;
  repairs: number;
  notes: string[];
  linkedNovels: number;
  signature: string;
}
const labels: Record<DataTable, string> = {
  worlds: "世界观", roles: "角色", conversations: "单人对话（含所选范围内的分支）", messages: "对话消息及状态快照",
  lorebookEntries: "世界书词条", scenarios: "场景", groupConversations: "群聊 / 多人剧情", groupMessages: "群聊消息、状态及记忆",
  summaryRecords: "对话摘要", roleMemories: "角色记忆", ttsConfigs: "角色语音设置", novels: "小说", novelChapters: "小说章节",
};
const targetTables = { world: "worlds", role: "roles", conversation: "conversations", group: "groupConversations", novel: "novels", scenario: "scenarios", lorebook: "lorebookEntries", chapter: "novelChapters", memory: "roleMemories" } as const;
interface Repair { table: DataTable; id: string; changes: Record<string, unknown> }

async function snapshot(storage = db): Promise<Snapshot> {
  return Object.fromEntries(await Promise.all(backupTables.map(async (table) => [table, await storage.table(table).toArray()]))) as Snapshot;
}

function makePlan(data: Snapshot, request: DeletionRequest) {
  const removed = Object.fromEntries(backupTables.map((table) => [table, new Set<string>()])) as Record<DataTable, Set<string>>;
  const existing = Object.fromEntries(backupTables.map((table) => [table, new Set(data[table].map((row) => row.id))])) as Record<DataTable, Set<string>>;
  const audit = request.kind === "orphans";
  const gone = (table: DataTable, id: string) => removed[table].has(id) || (audit && !existing[table].has(id));
  const select = <K extends DataTable>(table: K, predicate: (row: Snapshot[K][number]) => boolean) => {
    for (const row of data[table]) if (predicate(row)) removed[table].add(row.id);
  };
  if (request.kind in targetTables) removed[targetTables[request.kind as keyof typeof targetTables]].add(request.id);
  if (request.kind === "message") {
    const target = data.messages.find(row => row.id === request.id);
    if (target) {
      const tail = messageTail(data.messages.filter(row => row.conversationId === target.conversationId).sort((a, b) => +new Date(a.timestamp) - +new Date(b.timestamp)), target.id);
      for (const row of tail) removed.messages.add(row.id);
      const matchesMemory = removedMemoryPredicate(tail);
      select("roleMemories", row => row.conversationId === target.conversationId && matchesMemory(row));
      select("summaryRecords", row => row.conversationId === target.conversationId && row.originalMessageIds.some(id => removed.messages.has(id)));
    }
  }
  if (request.kind === "groupMessage") {
    const target = data.groupMessages.find(row => row.id === request.id);
    if (target) for (const row of messageTail(data.groupMessages.filter(row => row.groupConversationId === target.groupConversationId).sort((a, b) => +new Date(a.timestamp) - +new Date(b.timestamp)), target.id)) removed.groupMessages.add(row.id);
  }
  if (request.kind === "roleMemories") select("roleMemories", (row) => row.roleId === request.id);

  select("roles", (row) => gone("worlds", row.worldId));
  select("conversations", (row) => gone("worlds", row.worldId) || gone("roles", row.roleId));
  select("scenarios", (row) => gone("worlds", row.worldId) || gone("roles", row.roleId));
  select("lorebookEntries", (row) => gone("worlds", row.worldId));
  // Empty worldId is supported for groups created without a world.
  select("groupConversations", (row) => !!row.worldId && gone("worlds", row.worldId));
  select("messages", (row) => gone("conversations", row.conversationId));
  select("groupMessages", (row) => gone("groupConversations", row.groupConversationId));
  select("summaryRecords", (row) => gone("conversations", row.conversationId));
  select("roleMemories", (row) => gone("worlds", row.worldId) || gone("roles", row.roleId) || gone("conversations", row.conversationId));
  select("ttsConfigs", (row) => gone("roles", row.roleId));

  const linkedNovels = request.kind === "world" ? data.novels.filter((row) => row.worldId === request.id) : [];
  if (request.kind === "world" && request.deleteNovels) for (const row of linkedNovels) removed.novels.add(row.id);
  select("novelChapters", (row) => gone("novels", row.novelId));

  const repairs: Repair[] = [];
  // Explicit deletion also purges recoverable versions containing the deleted rows.
  for (const [table, child] of [["conversations", "messages"], ["groupConversations", "groupMessages"]] as const) {
    for (const parent of data[table]) {
      if (removed[table].has(parent.id)) continue;
      const deletedHere = data[child].some(message => removed[child].has(message.id) && ("groupConversationId" in message ? message.groupConversationId : message.conversationId) === parent.id);
      const memoryDeletedHere = table === "conversations" && data.roleMemories.some(memory => removed.roleMemories.has(memory.id) && memory.conversationId === parent.id);
      const kept = deletedHere || memoryDeletedHere ? [] : (parent.historyVersions ?? []);
      if ((deletedHere || memoryDeletedHere) && parent.memoryNotebook?.archives.length) repairs.push({ table, id: parent.id, changes: { memoryNotebook: { ...parent.memoryNotebook, archives: [] } } });
      if (kept.length !== (parent.historyVersions?.length ?? 0)) repairs.push({ table, id: parent.id, changes: { historyVersions: kept } });
    }
  }
  for (const row of data.conversations) {
    if (removed.conversations.has(row.id)) continue;
    const changes: Record<string, unknown> = {};
    if (row.branchOf && gone("conversations", row.branchOf)) changes.branchOf = null;
    if (row.scenarioId && gone("scenarios", row.scenarioId)) changes.scenarioId = null;
    if (Object.keys(changes).length) repairs.push({ table: "conversations", id: row.id, changes });
  }
  for (const row of data.groupConversations) {
    if (removed.groupConversations.has(row.id)) continue;
    if (row.branchOf && gone("groupConversations", row.branchOf)) repairs.push({ table: "groupConversations", id: row.id, changes: { branchOf: null } });
    const members = row.memberRoleIds.filter((id) => !gone("roles", id));
    if (members.length !== row.memberRoleIds.length) repairs.push({ table: "groupConversations", id: row.id, changes: { memberRoleIds: members, currentTurnIndex: 0 } });
  }
  for (const row of data.novels) {
    if (removed.novels.has(row.id)) continue;
    const changes: Record<string, unknown> = {};
    if (row.worldId && gone("worlds", row.worldId)) changes.worldId = undefined;
    const roleIds = row.roleIds?.filter((id) => !gone("roles", id));
    if (roleIds && roleIds.length !== row.roleIds?.length) changes.roleIds = roleIds;
    if (Object.keys(changes).length) repairs.push({ table: "novels", id: row.id, changes });
  }

  const ids = Object.fromEntries(backupTables.map((table) => [table, Array.from(removed[table]).filter((id) => existing[table].has(id)).sort()])) as Record<DataTable, string[]>;
  const counts = backupTables.filter((table) => ids[table].length).map((table) => ({ table, label: labels[table], count: ids[table].length }));
  const notes: string[] = [];
  if (linkedNovels.length && !request.deleteNovels) {
    const novelIds = new Set(linkedNovels.map((row) => row.id));
    notes.push(`保留 ${linkedNovels.length} 部关联小说及 ${data.novelChapters.filter((row) => novelIds.has(row.novelId)).length} 个章节，解除已删除的世界观和角色关联。小说中的设定、人物文本和正文仍保留。`);
  }
  if (repairs.some((row) => row.table === "groupConversations")) notes.push("保留群聊及其历史消息、状态快照，只从成员列表移除已删除角色。历史中仍可能出现该角色。");
  if (repairs.some((row) => row.table === "novels") && !linkedNovels.length) notes.push("保留小说及章节，只解除失效关联；小说中的人物、设定文本和正文仍保留。");
  if (request.kind === "message" || request.kind === "groupMessage") notes.push("删除所选消息及其后续消息，回到这条消息之前的剧情状态；同步删除关联记忆和摘要。无来源的旧记忆按时间清理，仅保留更早且未匹配被删原文的记录。此会话的旧版本也会清除，防止恢复已删内容；已有独立分支、其他对话和会话设置保留。删除AI回复会保留它之前的用户指令，可重新生成。");
  if (request.kind === "conversation") notes.push("已有分支作为独立剧情保留，包含分支创建时复制的消息、状态和记忆。只解除其与本对话的关联。");
  if (request.kind === "scenario" || request.kind === "lorebook") notes.push("保留已有对话及其中的历史内容；删除设定不会改写已生成的文本。");
  if (request.kind === "memory" || request.kind === "roleMemories") notes.push("清除记忆记录及对应会话可恢复的旧版本和自定义归档摘记，保留原始消息、摘要和历史状态；对话中仍可能包含这些内容。");
  if (audit) notes.push("只清理找不到所属世界观、角色、对话或小说的记录，并解除失效关联。独立小说、独立分支和保留的群聊历史不算残留。");
  notes.push("仅处理当前登录账号的数据；其他账号、API 设置和已导出的文件不受影响。");
  const preview: DeletionPreview = {
    counts, total: counts.reduce((sum, row) => sum + row.count, 0), repairs: repairs.length, notes, linkedNovels: linkedNovels.length,
    signature: JSON.stringify([ids, repairs]),
  };
  return { ids, repairs, preview };
}

export class DeletionChangedError extends Error {
  constructor() { super("关联数据已经变化，请核对更新后的范围，再次确认。"); }
}

export async function previewDeletion(request: DeletionRequest): Promise<DeletionPreview> {
  return withDataTransaction("r", async (db) => makePlan(await snapshot(db), request).preview);
}

export async function executeDeletion(request: DeletionRequest, expectedSignature?: string): Promise<DeletionPreview> {
  return withDataTransaction("rw", async (db) => {
    const plan = makePlan(await snapshot(db), request);
    if (expectedSignature !== undefined && plan.preview.signature !== expectedSignature) throw new DeletionChangedError();
    for (const table of backupTables) if (plan.ids[table].length) await db.table(table).bulkDelete(plan.ids[table]);
    for (const repair of plan.repairs) await db.table(repair.table).update(repair.id, repair.changes);
    // Check actual stored rows and references inside the transaction: any failure rolls everything back.
    for (const table of backupTables) {
      if (plan.ids[table].length && (await db.table(table).bulkGet(plan.ids[table])).some(Boolean)) throw new Error("删除核验未通过，已回滚本次操作。");
    }
    for (const repair of plan.repairs) {
      const row = await db.table(repair.table).get(repair.id);
      if (!row || Object.entries(repair.changes).some(([key, value]) => JSON.stringify(row[key]) !== JSON.stringify(value))) throw new Error("关联清理核验未通过，已回滚本次操作。");
    }
    return plan.preview;
  });
}

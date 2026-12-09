import Dexie, { type Table } from "dexie";
import type {
  World,
  Role,
  LorebookEntry,
  Scenario,
  Conversation,
  Message,
  GroupConversation,
  GroupMessage,
  SummaryRecord,
  TTSConfig,
  Settings,
  RoleMemory,
  Novel,
  NovelChapter,
} from "./types";

class AppDatabase extends Dexie {
  worlds!: Table<World, string>;
  roles!: Table<Role, string>;
  lorebookEntries!: Table<LorebookEntry, string>;
  scenarios!: Table<Scenario, string>;
  conversations!: Table<Conversation, string>;
  messages!: Table<Message, string>;
  groupConversations!: Table<GroupConversation, string>;
  groupMessages!: Table<GroupMessage, string>;
  summaryRecords!: Table<SummaryRecord, string>;
  ttsConfigs!: Table<TTSConfig, string>;
  settings!: Table<Settings, string>;
  roleMemories!: Table<RoleMemory, string>;
  novels!: Table<Novel, string>;
  novelChapters!: Table<NovelChapter, string>;

  constructor() {
    super("CharacterChatDB");
    this.version(1).stores({
      worlds: "id, name, createdAt, updatedAt",
      roles: "id, worldId, name, createdAt, updatedAt",
      lorebookEntries: "id, worldId, name, priority, enabled, constant",
      scenarios: "id, worldId, roleId, name",
      conversations: "id, roleId, worldId, scenarioId, branchOf, createdAt, updatedAt",
      messages: "id, conversationId, role, timestamp",
      groupConversations: "id, worldId, createdAt, updatedAt",
      groupMessages: "id, groupConversationId, speakerRoleId, role, timestamp",
      summaryRecords: "id, conversationId, createdAt",
      ttsConfigs: "id, roleId",
      settings: "id",
    });
    this.version(2).stores({
      worlds: "id, name, createdAt, updatedAt",
      roles: "id, worldId, name, createdAt, updatedAt",
      lorebookEntries: "id, worldId, name, priority, enabled, constant",
      scenarios: "id, worldId, roleId, name",
      conversations: "id, roleId, worldId, scenarioId, branchOf, createdAt, updatedAt",
      messages: "id, conversationId, role, timestamp",
      groupConversations: "id, worldId, createdAt, updatedAt",
      groupMessages: "id, groupConversationId, speakerRoleId, role, timestamp",
      summaryRecords: "id, conversationId, createdAt",
      ttsConfigs: "id, roleId",
      settings: "id",
      roleMemories: "id, roleId, worldId, type, importance, conversationId, createdAt",
    });
    this.version(3).stores({
      worlds: "id, name, createdAt, updatedAt",
      roles: "id, worldId, name, createdAt, updatedAt",
      lorebookEntries: "id, worldId, name, priority, enabled, constant",
      scenarios: "id, worldId, roleId, name",
      conversations: "id, roleId, worldId, scenarioId, branchOf, createdAt, updatedAt",
      messages: "id, conversationId, role, timestamp",
      groupConversations: "id, worldId, createdAt, updatedAt",
      groupMessages: "id, groupConversationId, speakerRoleId, role, timestamp",
      summaryRecords: "id, conversationId, createdAt",
      ttsConfigs: "id, roleId",
      settings: "id",
      roleMemories: "id, roleId, worldId, type, importance, conversationId, createdAt",
      novels: "id, createdAt, updatedAt",
      novelChapters: "id, novelId, chapterNumber, createdAt",
    });
  }
}

export const db = new AppDatabase();

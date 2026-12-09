import type { CollectionName } from './storage-contract';
export type BackupKind = 'automatic' | 'manual' | 'before-restore';
export type BackupCounts = Record<CollectionName, number>;
export interface LocalBackup { id: string; createdAt: string; kind: BackupKind; revision: number; bytes: number; counts: BackupCounts }
export interface LocalBackupList { backups: LocalBackup[]; error: string | null }
export interface RestorePreview { backup: LocalBackup; revision: number; changes: Array<{ collection: CollectionName; current: number; saved: number; added: number; removed: number; updated: number }> }
export const backupLabels: Record<CollectionName, string> = {
  worlds: '世界观', roles: '角色', lorebookEntries: '设定资料', scenarios: '场景', conversations: '单人对话', messages: '单人消息', groupConversations: '群聊与剧情', groupMessages: '群聊消息', summaryRecords: '历史摘要', ttsConfigs: '语音配置', settings: '个人设置与 API', roleMemories: '记忆', novels: '小说', novelChapters: '章节',
};

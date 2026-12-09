import { parseStoryResponse } from "../story-parser";
import { readBackupFile, writeBackupFile, removeBackupFile } from './backup-files';
import type { LocalBackup, LocalBackupList, BackupKind, BackupCounts, RestorePreview } from '../local-backup-types';
import { libraryKinds, type DataLibrary, type LibraryItem, type LibraryKind } from '../data-library';
import Sqlite from 'better-sqlite3';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createCipheriv, createDecipheriv, randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { validateOperation, type DataOperation, applyMutation, collections, emptyDataset, type Dataset, type DataRow, type CollectionName, type ReadFilter, filterRows } from '../storage-contract';
const directory = resolve(process.env.CHARACTER_CHAT_DATA_DIR || '.local-data');
mkdirSync(directory, { recursive: true });
const keyPath = resolve(directory, 'encryption.key');
try { writeFileSync(keyPath, randomBytes(32), { flag: 'wx', mode: 0o600 }); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }
const key = readFileSync(keyPath); if (key.length !== 32) throw new Error('本地密钥文件损坏，请从备份恢复');
const sqlite = new Sqlite(resolve(directory, 'character-chat.sqlite'));
sqlite.pragma('journal_mode = WAL'); sqlite.pragma('foreign_keys = ON'); sqlite.pragma('busy_timeout = 5000');
sqlite.exec(`CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, password TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS records (user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, collection TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(user_id,collection,id));
CREATE TABLE IF NOT EXISTS collection_versions (user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, collection TEXT NOT NULL, revision INTEGER NOT NULL, PRIMARY KEY(user_id,collection));
CREATE TABLE IF NOT EXISTS login_attempts (name TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL);`);
sqlite.exec(`CREATE TABLE IF NOT EXISTS local_backups (user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, id TEXT NOT NULL, metadata TEXT NOT NULL, PRIMARY KEY(user_id,id));
CREATE TABLE IF NOT EXISTS backup_status (user_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE, attempted_at INTEGER NOT NULL, error TEXT);
CREATE TABLE IF NOT EXISTS data_epochs (user_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE, epoch INTEGER NOT NULL);`);
sqlite.exec(`CREATE TABLE IF NOT EXISTS daily_usage (
  user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, day TEXT NOT NULL,
  scope TEXT NOT NULL, estimated INTEGER NOT NULL, input INTEGER NOT NULL, output INTEGER NOT NULL,
  total INTEGER NOT NULL, requests INTEGER NOT NULL, PRIMARY KEY(user_id,day,scope,estimated))`);

export function recordUsage(user: string, data: Record<string, unknown>) {
  const { scope, estimated, input, output, total } = data;
  if (typeof scope !== 'string' || !/^(?:other|(?:chat|group-chat|novel)\/[\w-]{1,128})$/.test(scope) ||
      typeof estimated !== 'boolean' || ![input, output, total].every(n => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 100000000)) {
    throw new StoreError('用量数据无效');
  }
  sqlite.prepare(`INSERT INTO daily_usage VALUES (?,date('now','localtime'),?,?,?,?,?,1)
    ON CONFLICT(user_id,day,scope,estimated) DO UPDATE SET input=input+excluded.input,
    output=output+excluded.output,total=total+excluded.total,requests=requests+1`)
    .run(user,scope,Number(estimated),input,output,total);
}

export function usageHistory(user: string, scope: string | null) {
  return sqlite.prepare(`SELECT day,estimated,SUM(input) AS input,SUM(output) AS output,
    SUM(total) AS total,SUM(requests) AS requests FROM daily_usage
    WHERE user_id=? AND (? IS NULL OR scope=?) GROUP BY day,estimated ORDER BY day DESC`).all(user,scope,scope);
}

export class StoreError extends Error { constructor(message: string, public status = 400, public code?: string) { super(message); } }
function encode(value: unknown, secret: boolean) {
  const text = JSON.stringify(value); if (!secret) return text;
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
  return 'enc:' + Buffer.concat([iv, cipher.update(text), cipher.final(), cipher.getAuthTag()]).toString('base64');
}
function decode(text: string) {
  if (!text.startsWith('enc:')) return JSON.parse(text);
  const data = Buffer.from(text.slice(4), 'base64'), cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0,12));
  cipher.setAuthTag(data.subarray(-16)); return JSON.parse(Buffer.concat([cipher.update(data.subarray(12,-16)), cipher.final()]).toString());
}
function passwordHash(password: string, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + scryptSync(password, salt, 64, { N: 32768, maxmem: 64 * 1024 * 1024 }).toString('hex');
}
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
export function authenticate(username: string, password: string, register: boolean) {
  if (typeof username !== 'string' || typeof password !== 'string') throw new StoreError('请输入账号和密码');
  username = username.trim().toLowerCase();
  if (!/^[a-z0-9_-]{3,32}$/.test(username) || password.length < 8 || password.length > 128) throw new StoreError('账号为 3–32 位字母、数字、下划线或短横线；密码为 8–128 位');
  const now = Date.now(), attempt = sqlite.prepare('SELECT * FROM login_attempts WHERE name=?').get(username) as { count:number; until:number } | undefined;
  if (attempt && attempt.until > now && attempt.count >= 10) throw new StoreError('尝试过于频繁，请 15 分钟后重试', 429);
  sqlite.prepare('INSERT INTO login_attempts VALUES (?,?,?) ON CONFLICT(name) DO UPDATE SET count=excluded.count,until=excluded.until').run(username, attempt && attempt.until > now ? attempt.count + 1 : 1, now + 15*60000);
  let account = sqlite.prepare('SELECT * FROM accounts WHERE username=?').get(username) as {id:string;username:string;password:string} | undefined;
  if (register) {
    if (account) throw new StoreError('该账号已存在');
    account = { id: randomUUID(), username, password: "" };
    sqlite.prepare('INSERT INTO accounts (id,username,password) VALUES (?,?,?)').run(account.id, username, passwordHash(password));
  } else {
    const stored = account?.password ?? passwordHash('dummy-password');
    const candidate = passwordHash(password, stored.split(':')[0]);
    if (!account || !timingSafeEqual(Buffer.from(stored), Buffer.from(candidate))) throw new StoreError('账号或密码不正确', 401);
  }
  sqlite.prepare('DELETE FROM login_attempts WHERE name=?').run(username);
  sqlite.prepare('DELETE FROM sessions WHERE expires < ?').run(now);
  const token = randomBytes(32).toString('base64url');
  sqlite.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token), account.id, now + 7*86400000);
  return { user: { id: account.id, username }, token };
}
export function sessionUser(token: string) {
  return sqlite.prepare('SELECT a.id,a.username,COALESCE(e.epoch,0) AS epoch FROM accounts a JOIN sessions s ON s.user_id=a.id LEFT JOIN data_epochs e ON e.user_id=a.id WHERE s.token=? AND s.expires>?').get(digest(token), Date.now()) as {id: string; username: string; epoch: number} | undefined;
}
export function logout(token: string) { sqlite.prepare('DELETE FROM sessions WHERE token=?').run(digest(token)); }
export function changePassword(user: string, currentPassword: string, nextPassword: string) {
  if (typeof currentPassword !== 'string' || currentPassword.length > 128 || typeof nextPassword !== 'string' || nextPassword.length < 8 || nextPassword.length > 128) throw new StoreError('新密码为 8–128 位');
  const account = sqlite.prepare('SELECT username,password FROM accounts WHERE id=?').get(user) as {username:string;password:string} | undefined;
  if (!account) throw new StoreError('请先登录',401);
  const now=Date.now(), name='password:'+user;
  const attempt=sqlite.prepare('SELECT count,until FROM login_attempts WHERE name=?').get(name) as {count:number;until:number}|undefined;
  if(attempt && attempt.until>now && attempt.count>=10) throw new StoreError('尝试过于频繁，请 15 分钟后重试',429);
  sqlite.prepare('INSERT INTO login_attempts VALUES (?,?,?) ON CONFLICT(name) DO UPDATE SET count=excluded.count,until=excluded.until').run(name,attempt && attempt.until>now ? attempt.count+1:1,now+15*60000);
  const candidate=passwordHash(currentPassword,account.password.split(':')[0]);
  if (!timingSafeEqual(Buffer.from(account.password),Buffer.from(candidate))) throw new StoreError('当前密码不正确');
  const password=passwordHash(nextPassword), token=randomBytes(32).toString('base64url');
  sqlite.transaction(()=>{
    sqlite.prepare('UPDATE accounts SET password=? WHERE id=?').run(password,user);
    sqlite.prepare('DELETE FROM sessions WHERE user_id=?').run(user);
    sqlite.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token),user,now+7*86400000);
    sqlite.prepare('DELETE FROM login_attempts WHERE name IN (?,?)').run(name,account.username);
  })();
  return {user:{id:user,username:account.username},token};
}
function tableName(name: string) { if (!collections.includes(name as CollectionName)) throw new StoreError('数据表无效'); return name; }
export function rows(user: string, table: string, filter?: ReadFilter): DataRow[] {
  tableName(table);
  if (filter !== undefined) {
    if (!filter || typeof filter.field !== 'string' || !/^[a-zA-Z][a-zA-Z0-9]{0,63}$/.test(filter.field) || !Array.isArray(filter.values) || filter.values.length>2000 || filter.values.some(v=>v!==null && (!['string','number','boolean'].includes(typeof v) || (typeof v==='number' && !Number.isFinite(v))))) throw new StoreError('查询条件无效');
    if (!filter.values.length) return [];
    // Settings are encrypted. Filter their IDs in SQL, other fields after decrypting.
    if (table==='settings' && filter.field!=='id') return filterRows(rows(user,table),filter);
    const field = filter.field === 'id' ? 'id' : `json_extract(value, '$.${filter.field}')`;
    const type = `json_type(value, '$.${filter.field}')`;
    const clauses: string[] = [], values: Array<string|number> = [];
    for (const kind of ['string','number','boolean']) {
      const matches = filter.values.filter(value => typeof value === kind);
      if (!matches.length || (filter.field === 'id' && kind !== 'string')) continue;
      const guard = filter.field === 'id' ? '' : kind === 'string' ? `${type}='text' AND ` : kind === 'number' ? `${type} IN ('integer','real') AND ` : `${type} IN ('true','false') AND `;
      clauses.push(`(${guard}${field} IN (${matches.map(()=>'?').join(',')}))`);
      values.push(...matches.map(value => typeof value === 'boolean' ? Number(value) : value as string|number));
    }
    if (filter.field !== 'id' && filter.values.includes(null)) clauses.push(`${type}='null'`);
    if (!clauses.length) return [];
    return (sqlite.prepare(`SELECT value FROM records WHERE user_id=? AND collection=? AND (${clauses.join(' OR ')})${table !== 'settings' ? " AND collection <> 'settings'" : ''} ORDER BY id`).all(user,table,...values) as {value:string}[]).map(row=>decode(row.value));
  }
  return (sqlite.prepare('SELECT value FROM records WHERE user_id=? AND collection=? ORDER BY id').all(user,table) as {value:string}[]).map(row=>decode(row.value));
}
// Index the parent references used by conversation, role and chapter reads.
for (const field of ['worldId','roleId','conversationId','groupConversationId','novelId','branchOf']) {
  sqlite.exec(`CREATE INDEX IF NOT EXISTS records_parent_${field} ON records(user_id,collection,json_extract(value,'$.${field}'),id) WHERE collection <> 'settings'`);
}
/** Small revision vector used to begin an optimistic transaction. */
export function dataVersions(user: string) {
  return sqlite.transaction(() => {
    const { revision } = sqlite.prepare('SELECT revision FROM accounts WHERE id=?').get(user) as {revision:number};
    const versions = Object.fromEntries(collections.map(name => [name, 0]));
    for (const row of sqlite.prepare('SELECT collection,revision FROM collection_versions WHERE user_id=?').all(user) as {collection:string;revision:number}[]) versions[row.collection] = row.revision;
    return { revision, versions };
  })();
}
function collectionVersion(user: string, table: string): number {
  return (sqlite.prepare('SELECT revision FROM collection_versions WHERE user_id=? AND collection=?').get(user, table) as {revision:number}|undefined)?.revision || 0;
}
export function versionedRows(user: string, table: string, filter?: ReadFilter) {
  return sqlite.transaction(() => ({ rows: rows(user, table, filter), version: collectionVersion(user, table) }))();
}
export function snapshot(user: string) {
  return sqlite.transaction(() => {
    const tables = emptyDataset(); for (const name of collections) tables[name] = rows(user, name);
    return { tables, ...dataVersions(user) };
  })();
}
function replace(user: string, table: string, data: DataRow[]) {
  tableName(table); if (!Array.isArray(data)) throw new StoreError('数据格式无效');
  const ids = new Set();
  for (const row of data) { if (!row || typeof row.id !== 'string' || !row.id || row.id.length > 200 || ids.has(row.id)) throw new StoreError('记录编号无效或重复'); ids.add(row.id); }
  sqlite.prepare('DELETE FROM records WHERE user_id=? AND collection=?').run(user, table);
  const insert = sqlite.prepare('INSERT INTO records VALUES (?,?,?,?)');
  for (const row of data) insert.run(user, table, row.id, encode(row, table === 'settings'));
}
function bump(user:string, table:string) {
  sqlite.prepare('INSERT INTO collection_versions VALUES (?,?,1) ON CONFLICT(user_id,collection) DO UPDATE SET revision=revision+1').run(user,table);
}
function applyStoredMutation(user: string, table: string, action: string, args: unknown[]) {
  let value: unknown;
  const write = (row: DataRow) => sqlite.prepare('INSERT INTO records VALUES (?,?,?,?) ON CONFLICT(user_id,collection,id) DO UPDATE SET value=excluded.value').run(user,table,row.id,encode(row,table==='settings'));
  if (['put','add','bulkPut','bulkAdd'].includes(action)) {
    const data=action.startsWith('bulk')?args[0]:[args[0]];
    if(!Array.isArray(data)) throw new StoreError('记录格式无效');
    for(const item of data) {
      const validated:DataRow[]=[];applyMutation(validated,'add',[item]); const row=validated[0];
      if(action==='add'||action==='bulkAdd') {
        if(sqlite.prepare('SELECT 1 FROM records WHERE user_id=? AND collection=? AND id=?').get(user,table,row.id)) throw new StoreError('记录已存在');
      }
      write(row); value=row.id;
    }
  } else if(action==='update') {
    if(typeof args[0]!=='string') throw new StoreError('记录编号无效');
    const data=rows(user,table,{field:'id',values:[args[0]]});
    if (data.length && args[3] !== undefined) {
      const current = data[0].composerDraft ?? { text: "", ending: "" };
      const patch = args[1] as { composerDraft?: unknown };
      if (![args[3], patch.composerDraft].some(draft => JSON.stringify(draft) === JSON.stringify(current))) {
        throw new StoreError("另一页面已更新草稿，请先复制当前输入，再刷新核对。", 409);
      }
    }
    value=applyMutation(data,action,args);if(value===1) write(data[0]);
  } else if(action==='delete'||action==='bulkDelete') {
    const ids=action==='delete'?[args[0]]:args[0];
    if(!Array.isArray(ids)||ids.some(id=>typeof id!=='string')) throw new StoreError('记录编号无效');
    const statement=sqlite.prepare('DELETE FROM records WHERE user_id=? AND collection=? AND id=?');
    for(const id of ids) statement.run(user,table,id);
  } else if(action==='clear') sqlite.prepare('DELETE FROM records WHERE user_id=? AND collection=?').run(user,table);
  else throw new StoreError('不支持的数据操作');
  return value;
}
export function mutate(user: string, table: string, action: string, args: unknown[]) {
  validateOperation({ table: table as CollectionName, action, args });
  checkAutomaticBackup(user);
  return sqlite.transaction(() => {
    const value = applyStoredMutation(user, table, action, args);
    bump(user,table); sqlite.prepare('UPDATE accounts SET revision=revision+1 WHERE id=?').run(user);
    return value;
  })();
}

/** Incremental transaction protocol. Versions cover read dependencies as well
 * as writes, including absent parents, so stale replies cannot resurrect data. */
export function commitOperations(user: string, versions: Record<string, number>, operations: DataOperation[], reads: string[] = []) {
  if (!versions || typeof versions !== 'object' || Array.isArray(versions) || !Array.isArray(operations) || operations.length > 10000 || !Array.isArray(reads) || reads.length > collections.length) throw new StoreError('事务格式无效');
  for (const operation of operations) validateOperation(operation);
  const touched = new Set(operations.map(operation => operation.table));
  const dependencies = new Set([...reads, ...touched]);
  for (const table of dependencies) {
    tableName(table);
    if (!Object.hasOwn(versions, table) || !Number.isSafeInteger(versions[table]) || versions[table] < 0) throw new StoreError('版本信息无效');
  }
  if (operations.length) checkAutomaticBackup(user);
  const apply = sqlite.transaction(() => {
    for (const table of dependencies) {
      if (versions[table] !== collectionVersion(user, table)) throw new StoreError('数据已在其他操作中更新，本次未覆盖，请刷新后重试', 409);
    }
    for (const operation of operations) applyStoredMutation(user, operation.table, operation.action, operation.args);
    for (const table of touched) bump(user, table);
    if (touched.size) sqlite.prepare('UPDATE accounts SET revision=revision+1 WHERE id=?').run(user);
  });
  return operations.length ? apply.immediate() : apply();
}

export function commit(user: string, revision: number | Record<string, number>, tables: Partial<Dataset>, reads: string[] = []) {
  checkAutomaticBackup(user);
  return sqlite.transaction(() => {
    const current = sqlite.prepare('SELECT revision FROM accounts WHERE id=?').get(user) as {revision:number};
    const conflict = () => { throw new StoreError('数据已在其他操作中更新，本次未覆盖，请刷新后重试', 409); };
    if (typeof revision === 'number') { if (!Number.isSafeInteger(revision) || current.revision !== revision) conflict(); }
    else {
      if (!revision || !Array.isArray(reads) || reads.length > collections.length) throw new StoreError('版本信息无效');
      for (const table of Array.from(new Set([...reads, ...Object.keys(tables || {})]))) {
        tableName(table); const value = (sqlite.prepare('SELECT revision FROM collection_versions WHERE user_id=? AND collection=?').get(user,table) as {revision:number}|undefined)?.revision || 0;
        if (revision[table] !== value) conflict();
      }
    }
    if (!tables || typeof tables !== 'object' || Array.isArray(tables)) throw new StoreError('事务格式无效');
    for (const [table,data] of Object.entries(tables)) { replace(user, table, data!); bump(user, table); }
    sqlite.prepare('UPDATE accounts SET revision=revision+1 WHERE id=?').run(user);
  })();
}


export function findPassages(user: string, query: unknown, favorites: boolean, offset: number) {
  if (typeof query !== "string" || query.length > 200 || (!query.trim() && !favorites) ||
    !Number.isSafeInteger(offset) || offset < 0) throw new StoreError("请输入 1 至 200 字的搜索内容，或选择收藏");
  const needle = query.trim().toLowerCase();
  const result = [];
  const matches = sqlite.prepare(`SELECT collection, id, json_extract(value,'$.content') AS content,
    json_extract(value,'$.role') AS role, json_extract(value,'$.favorite') AS favorite,
    COALESCE(json_extract(value,'$.novelId'),json_extract(value,'$.groupConversationId'),json_extract(value,'$.conversationId')) AS parent
    FROM records WHERE user_id=? AND collection IN ('messages','groupMessages','novelChapters')
    AND (?=0 OR json_extract(value,'$.favorite')=1)
    ORDER BY COALESCE(json_extract(value,'$.timestamp'),json_extract(value,'$.updatedAt')) DESC,collection,id`)
    .iterate(user, Number(favorites)) as Iterable<{ collection: string; id: string; content: string; role?: string; favorite?: number; parent: string }>;
  for (const row of matches) {
    if (row.role === "system" || typeof row.content !== "string") continue;
    const text = row.role === "assistant" ? parseStoryResponse(row.content).narrative : row.content;
    const index = text.toLowerCase().indexOf(needle);
    if (index < 0) continue;
    if (offset > 0) { offset--; continue; }
    const kind = row.collection === "novelChapters" ? "novel" : row.collection === "messages" ? "conversation" : "group";
    result.push({ kind, id: row.id, parent: row.parent, favorite: !!row.favorite,
      excerpt: text.slice(Math.max(0, index - 35), index + needle.length + 85) });
    if (result.length === 21) break;
  }
  return { items: result.slice(0, 20), more: result.length > 20 };
}

/** Metadata only: the management page never needs API credentials or message bodies. */
export function dataLibrary(user: string): DataLibrary {
  return sqlite.transaction(() => {
    const kinds: Record<string, LibraryKind> = { worlds:'world', roles:'role', conversations:'conversation', groupConversations:'group', novels:'novel', lorebookEntries:'lorebook', scenarios:'scenario' };
    const metadata = sqlite.prepare(`SELECT collection,id,
      COALESCE(json_extract(value,'$.name'),json_extract(value,'$.title')) AS name,
      json_extract(value,'$.worldId') AS worldId,json_extract(value,'$.roleId') AS roleId,
      json_extract(value,'$.mode') AS mode,
      COALESCE(json_extract(value,'$.updatedAt'),json_extract(value,'$.createdAt')) AS updatedAt
      FROM records WHERE user_id=? AND collection IN ('worlds','roles','conversations','groupConversations','novels','lorebookEntries','scenarios')`).all(user) as Array<{collection:string;id:string;name:unknown;worldId:unknown;roleId:unknown;mode:unknown;updatedAt:unknown}>;
    const counts = Object.fromEntries(libraryKinds.map(kind => [kind, 0])) as DataLibrary['counts'];
    const items: LibraryItem[] = metadata.map(row => {
      const kind = kinds[row.collection]; counts[kind]++;
      return { id:row.id, kind, name:typeof row.name === 'string' && row.name ? row.name : '未命名',
        worldId:typeof row.worldId === 'string' ? row.worldId : undefined,
        roleId:typeof row.roleId === 'string' ? row.roleId : undefined,
        mode:row.mode === 'chat' || row.mode === 'story' ? row.mode : undefined,
        updatedAt:typeof row.updatedAt === 'string' ? row.updatedAt : null };
    });
    const totals = sqlite.prepare("SELECT collection,COUNT(*) AS count FROM records WHERE user_id=? AND collection IN ('messages','groupMessages','novelChapters') GROUP BY collection").all(user) as Array<{collection:string;count:number}>;
    return { items, counts, messages:totals.filter(row => row.collection !== 'novelChapters').reduce((sum,row) => sum+row.count,0), chapters:totals.find(row => row.collection === 'novelChapters')?.count || 0 };
  })();
}


const automaticInterval = 15 * 60_000;
const automaticRetention = 30;
export function listLocalBackups(user: string): LocalBackupList {
  const backups = (sqlite.prepare('SELECT metadata FROM local_backups WHERE user_id=?').all(user) as {metadata:string}[])
    .map(row => JSON.parse(row.metadata) as LocalBackup).sort((a,b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  const status = sqlite.prepare('SELECT error FROM backup_status WHERE user_id=?').get(user) as {error:string|null}|undefined;
  return { backups, error: status?.error || null };
}
export function deleteLocalBackup(user: string, id: string) {
  return sqlite.transaction(() => {
    const owned = sqlite.prepare("SELECT 1 FROM local_backups WHERE user_id=? AND id=?").get(user, id);
    if (!owned) throw new StoreError("备份已移除或不属于当前账号，请刷新列表", 404);
    try { removeBackupFile(directory, user, id); }
    catch { throw new StoreError("无法移除备份文件，请检查文件权限后重试", 503); }
    sqlite.prepare("DELETE FROM local_backups WHERE user_id=? AND id=?").run(user, id);
    return { ok: true };
  }).immediate();
}
function backupStatus(user: string, error: string | null) {
  sqlite.prepare('INSERT INTO backup_status VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET attempted_at=excluded.attempted_at,error=excluded.error').run(user,Date.now(),error);
}
function accountRevision(user: string) {
  const row = sqlite.prepare('SELECT revision FROM accounts WHERE id=?').get(user) as {revision:number}|undefined;
  if (!row) throw new StoreError('请先登录',401);
  return row.revision;
}
function saveLocalBackup(user: string, kind: BackupKind): LocalBackup {
  return sqlite.transaction(() => {
    const source = snapshot(user), id = randomUUID();
    const backup: LocalBackup = { id, kind, revision:source.revision, createdAt:new Date().toISOString(), bytes:0,
      counts:Object.fromEntries(collections.map(name => [name,source.tables[name].length])) as BackupCounts };
    const encrypted = encode({version:1, owner:user, id, tables:source.tables}, true);
    backup.bytes = Buffer.byteLength(encrypted);
    writeBackupFile(directory,user,id,encrypted);
    sqlite.prepare('INSERT INTO local_backups VALUES (?,?,?)').run(user,id,JSON.stringify(backup));
    backupStatus(user,null);
    return backup;
  }).immediate();
}
export function createLocalBackup(user: string): LocalBackup {
  try { return saveLocalBackup(user,'manual'); }
  catch { backupStatus(user,'备份未成功，请检查磁盘空间和数据目录权限后重试。'); throw new StoreError('备份未成功，当前资料仍保留；请检查磁盘空间和数据目录权限。',503); }
}
/** Called before writes and once a minute while the app is open. No timer is required on the server. */
export function checkAutomaticBackup(user: string) {
  const status = sqlite.prepare('SELECT attempted_at FROM backup_status WHERE user_id=?').get(user) as {attempted_at:number}|undefined;
  if (status && Date.now() - status.attempted_at < 60_000) return;
  try {
    sqlite.transaction(() => {
      const latest = listLocalBackups(user).backups[0];
      if (latest && (latest.revision === accountRevision(user) || Date.now() - Date.parse(latest.createdAt) < automaticInterval)) return;
      // A new, empty account has nothing to protect yet.
      if (!sqlite.prepare('SELECT 1 FROM records WHERE user_id=? LIMIT 1').get(user)) return;
      saveLocalBackup(user,'automatic');
    }).immediate();
    // Pruning cannot roll back the newly written backup or invalidate other file entries.
    const obsolete = listLocalBackups(user).backups.filter(item => item.kind === 'automatic').slice(automaticRetention);
    for (const item of obsolete) {
      removeBackupFile(directory,user,item.id);
      sqlite.prepare('DELETE FROM local_backups WHERE user_id=? AND id=?').run(user,item.id);
    }
  } catch {
    // Backup failure must not make a successful creative save look like a failed save.
    backupStatus(user,'自动备份未成功，请检查磁盘空间和数据目录权限；创作保存仍可继续。');
  }
}
function loadLocalBackup(user: string, id: string) {
  const index = sqlite.prepare('SELECT metadata FROM local_backups WHERE user_id=? AND id=?').get(user,id) as {metadata:string}|undefined;
  if (!index) throw new StoreError('备份不存在或不属于当前账号',404);
  try {
    const payload = decode(readBackupFile(directory,user,id));
    if (payload.version !== 1 || payload.owner !== user || payload.id !== id || !payload.tables || Object.keys(payload.tables).length !== collections.length) throw new Error('Invalid backup');
    for (const name of collections) {
      const data = payload.tables[name];
      if (!Array.isArray(data)) throw new Error('Invalid collection');
      const ids = new Set<string>();
      for (const row of data) { if (!row || typeof row.id !== 'string' || !row.id || row.id.length > 200 || ids.has(row.id)) throw new Error('Invalid row'); ids.add(row.id); }
    }
    return {backup:JSON.parse(index.metadata) as LocalBackup, tables:payload.tables as Dataset};
  } catch { throw new StoreError('备份文件缺失、损坏或无法解密，当前资料未修改。',422); }
}
export function previewLocalRestore(user: string, id: string): RestorePreview {
  const saved = loadLocalBackup(user,id), current = snapshot(user);
  const changes = collections.map(collection => {
    const before = new Map(current.tables[collection].map(row => [row.id,JSON.stringify(row)]));
    const after = new Map(saved.tables[collection].map(row => [row.id,JSON.stringify(row)]));
    return { collection, current:before.size, saved:after.size,
      added:Array.from(after.keys()).filter(id => !before.has(id)).length,
      removed:Array.from(before.keys()).filter(id => !after.has(id)).length,
      updated:Array.from(after).filter(([id,value]) => before.has(id) && before.get(id) !== value).length };
  });
  return {backup:saved.backup, revision:current.revision, changes};
}
export function restoreLocalBackup(user: string, id: string, revision: number) {
  const saved = loadLocalBackup(user,id);
  const verify = () => { if (!Number.isSafeInteger(revision) || revision !== accountRevision(user)) throw new StoreError('预览后资料已有变化，请重新预览后再恢复。',409); };
  verify();
  // This durable checkpoint is deliberately committed separately: even a failed restore retains it.
  let safety: LocalBackup;
  try { safety = saveLocalBackup(user,'before-restore'); }
  catch { throw new StoreError('未能保存恢复前副本，已取消恢复；当前资料未修改。',503); }
  sqlite.transaction(() => {
    verify();
    for (const name of collections) { replace(user,name,saved.tables[name]); bump(user,name); }
    sqlite.prepare('UPDATE accounts SET revision=revision+1 WHERE id=?').run(user);
    sqlite.prepare('INSERT INTO data_epochs VALUES (?,1) ON CONFLICT(user_id) DO UPDATE SET epoch=epoch+1').run(user);
  }).immediate();
  return {ok:true, safetyBackupId:safety.id};
}

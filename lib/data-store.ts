/* eslint-disable @typescript-eslint/no-explicit-any -- This adapter handles the existing heterogeneous record schema; domain callers retain their table types. */
import { db as legacyDb } from './db';
import { collections, reviveData, type ReadFilter, type DataRow, type DataVersions } from './storage-contract';
import { DataTransaction } from './data-transaction';
type Database = typeof legacyDb;
let accountId = '', dataEpoch = 0;
export function currentAccountId() { return accountId; }
export function bindAccount(id: string, epoch = 0) { accountId = id; dataEpoch = epoch; }
export async function accountRequest(path: string, init: RequestInit = {}) {
  const owner = accountId;
  let response: Response;
  try { response = await fetch(path, { ...init, cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-Character-Chat': '1', ...(owner ? { 'X-Account-Id': owner, 'X-Data-Epoch': String(dataEpoch) } : {}), ...init.headers } }); } catch { throw new Error('连接本地服务失败，请确认服务正在运行后重试'); }
  let body;
  try { body = await response.json(); } catch { throw new Error('服务返回了无效响应，请稍后重试'); }
  if (!response.ok) {
    if (body.code === 'DATA_RESTORED') window.dispatchEvent(new Event('account-data-restored'));
    if (path !== '/api/auth' && (response.status === 401 || body.code === 'ACCOUNT_CHANGED')) window.dispatchEvent(new Event('account-expired'));
    throw new Error(body.error || '本地服务请求失败');
  }
  if (owner && owner !== accountId) throw new Error('账号已切换，请重新操作');
  return reviveData(body);
}
// Serialize this page's writes, including entire explicit transactions. A draft
// update cannot race a reply commit; other tabs are guarded by server versions.
let writeQueue: Promise<unknown> = Promise.resolve();
function enqueueWrite<T>(operation: () => Promise<T>): Promise<T> {
  const owner = accountId, epoch = dataEpoch;
  const result = writeQueue.then(() => { if (owner !== accountId || epoch !== dataEpoch) throw new Error('账号或资料已变化，请重新操作'); return operation(); });
  writeQueue = result.catch(() => undefined);
  return result;
}
/** Use the last acknowledged draft, even when several keystrokes are queued. */
export function saveComposerDraft(table: string, id: string, draft: import("./types").ComposerDraft,
  cursor: { value: import("./types").ComposerDraft }) {
  return enqueueWrite(async () => {
    const result = await accountRequest("/api/data", { method: "POST",
      body: JSON.stringify({ table, action: "update", args: [id, { composerDraft: draft }, [], cursor.value] }) });
    if (result.value) cursor.value = draft;
    return result.value;
  });
}
export async function flushWrites() { await writeQueue; }
function changed(tables: string[]) { window.dispatchEvent(new CustomEvent('data-changed', { detail: tables })); }
interface Backend { read(name: string, filter?: ReadFilter): Promise<DataRow[]>; mutate(name: string, action: string, args: any[]): Promise<any> }
class Query {
  constructor(private backend: Backend, public name: string, private predicates: Array<(row: any) => boolean> = [], private order?: string, private reversed = false, private selection?: ReadFilter) {}
  filter(fn: (row: any) => boolean) { return new Query(this.backend, this.name, [...this.predicates, fn], this.order, this.reversed, this.selection); }
  reverse() { return new Query(this.backend, this.name, this.predicates, this.order, !this.reversed, this.selection); }
  async toArray(): Promise<any[]> {
    let rows = (await this.backend.read(this.name, this.selection)).filter(row => this.predicates.every(fn => fn(row)));
    if (this.order) { const key = this.order; rows = rows.filter(r => r[key] !== undefined).sort((a,b) => a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : a.id.localeCompare(b.id)); }
    return this.reversed ? rows.reverse() : rows;
  }
  async sortBy(key: string) { return (await this.toArray()).sort((a,b) => (a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0) * (this.reversed ? -1 : 1)); }
  async first() { return (await this.toArray())[0]; }
  async count() { return (await this.toArray()).length; }
  async each(fn: (row: any) => void) { (await this.toArray()).forEach(fn); }
  async delete() { const rows = await this.toArray(); await this.backend.mutate(this.name, 'bulkDelete', [rows.map(r => r.id)]); return rows.length; }
}
class DataTable extends Query {
  constructor(public name: string, private port: Backend) { super(port, name); }
  where(key: string) {
    return { equals: (value: any) => new Query(this.port, this.name, [], undefined, false, { field: key, values: [value instanceof Date ? value.toISOString() : value] }),
      anyOf: (values: any[]) => new Query(this.port, this.name, [], undefined, false, { field: key, values }) };
  }
  orderBy(key: string) { return new Query(this.port, this.name, [], key); }
  async get(id: string) { return (await this.port.read(this.name, {field:'id',values:[id]}))[0]; }
  async bulkGet(ids: string[]) { const rows = await this.port.read(this.name, {field:"id",values:ids}); return ids.map(id => rows.find(row => row.id === id)); }
  put(row: any) { return this.port.mutate(this.name, 'put', [row]); }
  add(row: any) { return this.port.mutate(this.name, 'add', [row]); }
  bulkPut(rows: any[]) { return this.port.mutate(this.name, 'bulkPut', [rows]); }
  bulkAdd(rows: any[]) { return this.port.mutate(this.name, 'bulkAdd', [rows]); }
  update(id: string, patch: any) { return this.port.mutate(this.name, 'update', [id, patch, Object.keys(patch).filter(key => patch[key] === undefined)]); }
  delete(id?: string) { return id === undefined ? super.delete() : this.port.mutate(this.name, 'delete', [id]); }
  bulkDelete(ids: string[]) { return this.port.mutate(this.name, 'bulkDelete', [ids]); }
  clear() { return this.port.mutate(this.name, 'clear', []); }
}
function databaseFor(port: Backend): Database {
  const tables = collections.map(name => new DataTable(name, port));
  return { ...Object.fromEntries(tables.map(table => [table.name, table])), tables, table: (name: string) => tables.find(t => t.name === name)! } as unknown as Database;
}
async function readRemote(name: string, filter?: ReadFilter, expectedVersion?: number, guard = () => {}): Promise<DataRow[]> {
  if (filter && !filter.values.length) return [];
  const url = (selection?: ReadFilter) => {
    const query = new URLSearchParams({ table: name });
    if (selection) query.set('filter', JSON.stringify(selection));
    return '/api/data?' + query;
  };
  const fetchRows = async (selection?: ReadFilter) => {
    guard();
    const result = await accountRequest(url(selection));
    guard();
    if (expectedVersion !== undefined && result.version !== expectedVersion) throw new Error('数据已在其他操作中更新，请刷新后重试');
    return result.rows as DataRow[];
  };
  if (!filter || url(filter).length <= 6000) return fetchRows(filter);
  // Large anyOf/bulkGet queries must fit HTTP request-line limits as well.
  const rows = new Map<string, DataRow>();
  let values: ReadFilter['values'] = [];
  const read = async () => { for (const row of await fetchRows({ ...filter, values })) rows.set(row.id, row); };
  for (const value of new Set(filter.values)) {
    if (values.length && url({ ...filter, values: [...values, value] }).length > 6000) { await read(); values = []; }
    values.push(value);
  }
  if (values.length) await read();
  return Array.from(rows.values()).sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
const remote = databaseFor({ read: readRemote,
  mutate: (table, action, args) => enqueueWrite(async () => { const result = await accountRequest('/api/data', { method: 'POST', body: JSON.stringify({ table, action, args }) }); changed([table]); return result.value; }) });
// Unit tests exercise the same domain services against their isolated IndexedDB fixture.
// Browser production code always uses authenticated server storage.
export const db: Database = typeof window === 'undefined' ? legacyDb : remote;
export async function withDataTransaction<T>(mode: 'r' | 'rw', callback: (tx: Database) => Promise<T>): Promise<T> {
  if (typeof window === 'undefined') return legacyDb.transaction(mode, legacyDb.tables, () => callback(legacyDb));
  return enqueueWrite(async () => {
    const owner = accountId, epoch = dataEpoch;
    const guard = () => { if (owner !== accountId || epoch !== dataEpoch) throw new Error('账号或资料已变化，请重新操作'); };
    const snapshot: DataVersions = await accountRequest('/api/data?view=versions');
    guard();
    const transaction = new DataTransaction((name, filter) => readRemote(name, filter, snapshot.versions[name], guard), mode === 'rw');
    const result = await callback(databaseFor(transaction));
    const changes = await transaction.finish();
    guard();
    if (changes.operations.length || changes.reads.length) {
      // Validate read-only transactions too: exports and deletion previews must
      // never combine records from different concurrent versions.
      await accountRequest('/api/data', { method: 'POST', body: JSON.stringify({ action: 'apply', versions: snapshot.versions, ...changes }) });
      guard();
      if (changes.operations.length) changed(Array.from(new Set(changes.operations.map(operation => operation.table))));
    }
    return result;
  });
}

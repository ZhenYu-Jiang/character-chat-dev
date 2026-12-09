/* eslint-disable @typescript-eslint/no-explicit-any -- This adapter handles the existing heterogeneous record schema; domain callers retain their table types. */
// JSON-compatible boundary shared by local storage and future remote adapters.
export const collections = ['worlds','roles','lorebookEntries','scenarios','conversations','messages','groupConversations','groupMessages','summaryRecords','ttsConfigs','settings','roleMemories','novels','novelChapters'] as const;
export type CollectionName = typeof collections[number];
export type DataRow = { id: string; [key: string]: any };
export type Dataset = Record<CollectionName, DataRow[]>;
export interface ReadFilter { field: string; values: Array<string | number | boolean | null> }
export function filterRows(rows: DataRow[], filter?: ReadFilter): DataRow[] {
  return filter ? rows.filter(row => filter.values.some(value => row[filter.field] instanceof Date ? +row[filter.field] === +new Date(value as string) : row[filter.field] === value)) : rows;
}
export type DataSnapshot = { revision: number; versions: Record<string, number>; tables: Dataset };
export function emptyDataset(): Dataset { return Object.fromEntries(collections.map(name => [name, []])) as unknown as Dataset; }
export function reviveData<T>(value: T): T {
  return JSON.parse(JSON.stringify(value), (key, item) => ['createdAt','updatedAt','timestamp'].includes(key) && typeof item === 'string' && Number.isFinite(Date.parse(item)) ? new Date(item) : item);
}
export function applyMutation(rows: DataRow[], action: string, args: any[]): unknown {
  const valid = (row: DataRow) => { if (!row || typeof row.id !== 'string' || !row.id || row.id.length > 200) throw new Error('记录编号无效'); };
  if (action === 'put' || action === 'add') {
    const row = args[0]; valid(row); const i = rows.findIndex(r => r.id === row.id);
    if (action === 'add' && i >= 0) throw new Error('记录已存在');
    if (i < 0) rows.push(structuredClone(row)); else rows[i] = structuredClone(row);
    return row.id;
  }
  if (action === 'bulkPut' || action === 'bulkAdd') {
    if (!Array.isArray(args[0])) throw new Error('记录格式无效');
    for (const row of args[0]) applyMutation(rows, action === 'bulkPut' ? 'put' : 'add', [row]);
    return args[0].at(-1)?.id;
  }
  if (action === 'update') {
    const row = rows.find(r => r.id === args[0]); if (!row) return 0;
    if (args[1]?.id !== undefined && args[1].id !== row.id) throw new Error('不能修改记录编号');
    for (const [key, value] of Object.entries(args[1] ?? {})) {
      if (['__proto__','constructor','prototype'].includes(key)) throw new Error('字段无效');
      if (value === undefined) delete row[key]; else row[key] = structuredClone(value);
    }
    for (const key of args[2] ?? []) { if (key === 'id') throw new Error('不能删除记录编号'); delete row[key]; }
    return 1;
  }
  if (action === 'delete' || action === 'bulkDelete' || action === 'clear') {
    const ids = action === 'delete' ? [args[0]] : args[0];
    for (let i = rows.length - 1; i >= 0; i--) if (action === 'clear' || ids.includes(rows[i].id)) rows.splice(i, 1);
    return;
  }
  throw new Error('不支持的数据操作');
}

export type DataVersions = Pick<DataSnapshot, 'revision' | 'versions'>;
export interface DataOperation { table: CollectionName; action: string; args: any[] }

/** Validate the wire format before either an in-memory or SQLite mutation. */
export function validateOperation(operation: DataOperation): void {
  if (!operation || !collections.includes(operation.table) || !Array.isArray(operation.args)) throw new Error('操作参数无效');
  const { action, args } = operation;
  const id = (value: unknown) => { if (typeof value !== 'string' || !value || value.length > 200) throw new Error('记录编号无效'); };
  const row = (value: DataRow) => { if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('记录格式无效'); id(value.id); };
  if (action === 'put' || action === 'add') row(args[0]);
  else if (action === 'bulkPut' || action === 'bulkAdd') {
    if (!Array.isArray(args[0])) throw new Error('记录格式无效');
    args[0].forEach(row);
  } else if (action === 'update') {
    id(args[0]);
    if (!args[1] || typeof args[1] !== 'object' || Array.isArray(args[1])) throw new Error('更新字段无效');
    if (Object.hasOwn(args[1], 'id') && args[1].id !== args[0]) throw new Error('不能修改记录编号');
    if (Object.keys(args[1]).some(key => ['__proto__', 'constructor', 'prototype'].includes(key))) throw new Error('字段无效');
    if (args[2] !== undefined && (!Array.isArray(args[2]) || args[2].some((key: unknown) => typeof key !== 'string' || ['id', '__proto__', 'constructor', 'prototype'].includes(key)))) throw new Error('删除字段无效');
  } else if (action === 'delete') id(args[0]);
  else if (action === 'bulkDelete') { if (!Array.isArray(args[0])) throw new Error('记录编号无效'); args[0].forEach(id); }
  else if (action !== 'clear') throw new Error('不支持的数据操作');
}

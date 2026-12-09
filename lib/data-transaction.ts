import { applyMutation, filterRows, validateOperation, type CollectionName, type DataOperation, type DataRow, type ReadFilter } from './storage-contract';

/** A short-lived client transaction: cache only requested selections, overlay
 * pending rows, then send an operation log. Server versions guard every read
 * and write; no persistent client cache can outlive a restore or account switch. */
export class DataTransaction {
  readonly reads = new Set<string>();
  readonly operations: DataOperation[] = [];
  private cache = new Map<string, Promise<DataRow[]>>();
  private overlay = new Map<string, Map<string, DataRow | null>>();
  private cleared = new Set<string>();
  private queue: Promise<void> = Promise.resolve();
  private failure: unknown;

  constructor(private readBase: (table: string, filter?: ReadFilter) => Promise<DataRow[]>, private writable: boolean) {}

  private async readRows(table: string, filter?: ReadFilter): Promise<DataRow[]> {
    this.reads.add(table);
    // Capture the view at invocation, before subsequent local writes can run.
    const pending = new Map(this.overlay.get(table));
    const cleared = this.cleared.has(table);
    let base: DataRow[] = [];
    if (!cleared) {
      const key = JSON.stringify([table, filter]);
      let loaded = this.cache.get(key);
      if (!loaded) { loaded = this.readBase(table, filter); this.cache.set(key, loaded); }
      base = await loaded;
    }
    const result = new Map(base.map(row => [row.id, row]));
    for (const [id, row] of pending) { if (row === null) result.delete(id); else result.set(id, row); }
    return structuredClone(filterRows(Array.from(result.values()), filter));
  }

  async read(table: string, filter?: ReadFilter) {
    const selection = structuredClone(filter);
    try {
      await this.queue;
      if (this.failure) throw this.failure;
      return await this.readRows(table, selection);
    } catch (error) { this.failure = error; throw error; }
  }

  mutate(table: string, action: string, args: unknown[]): Promise<unknown> {
    // Copy before queuing, so later caller changes cannot alter a pending save.
    const operation: DataOperation = { table: table as CollectionName, action, args: structuredClone(args) };
    const result = this.queue.then(async () => {
      if (this.failure) throw this.failure;
      if (!this.writable) throw new Error('只读事务不能写入');
      validateOperation(operation);
      const values = operation.args;
      let current: DataRow[] = [];
      if (action === 'add' || action === 'update' || action === 'bulkAdd') {
        const ids = action === 'update' ? [values[0]] : action === 'add' ? [values[0].id] : values[0].map((row: DataRow) => row.id);
        current = await this.readRows(table, { field: 'id', values: ids });
      }
      const value = applyMutation(current, action, values);
      let overlay = this.overlay.get(table);
      if (!overlay) { overlay = new Map(); this.overlay.set(table, overlay); }
      if (action === 'clear') { overlay.clear(); this.cleared.add(table); }
      else if (action === 'delete' || action === 'bulkDelete') {
        for (const id of action === 'delete' ? [values[0]] : values[0]) overlay.set(id, null);
      } else for (const row of current) overlay.set(row.id, row);
      this.operations.push(operation);
      return value;
    });
    // A caught mutation failure still aborts the transaction; partial batches
    // must not accidentally commit when a callback swallows an error.
    this.queue = result.then(() => undefined, error => { this.failure = error; });
    return result;
  }

  async finish() {
    await this.queue;
    if (this.failure) throw this.failure;
    return { reads: Array.from(this.reads), operations: this.operations };
  }
}

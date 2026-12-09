import { extractMemoryDigest } from "./memory-digest";
import { memoryParagraph } from "./memory-paragraph";

export const MEMORY_BATCH_SIZE = 10;
export const MEMORY_CONTEXT_BUDGET = 8000;
export const RECENT_MEMORY_COUNT = 5;

export interface MemorySource { content: string; importance?: number; type?: string; kind?: string; sourceMessageId?: string }
export interface MemoryExcerpt {
  content: string;
  sourceNumbers: number[];
  importance: number;
  kind: string;
}
export interface MemoryBatch {
  number: number;
  originals: Array<{ number: number; content: string }>;
  excerpts: MemoryExcerpt[];
  summary: string;
  digest: string;
  fingerprint: string;
  sourceIds: string[];
}

/** Legacy multi-point memories from one reply form one turn, without rewriting storage. */
export function memoryTurns(memories: Array<MemorySource | string>): MemorySource[] {
  const turns: Array<{ source: MemorySource; contents: string[] }> = [];
  const grouped = new Map<string, typeof turns[number]>();
  for (const value of memories) {
    const memory = typeof value === "string" ? { content: value } : value;
    if (!memory.content.trim()) continue;
    const previous = memory.sourceMessageId ? grouped.get(memory.sourceMessageId) : undefined;
    if (previous) {
      previous.contents.push(memory.content);
      previous.source.importance = Math.max(previous.source.importance ?? 3, memory.importance ?? 3);
    } else {
      const turn = { source: { ...memory }, contents: [memory.content] };
      turns.push(turn);
      if (memory.sourceMessageId) grouped.set(memory.sourceMessageId, turn);
    }
  }
  return turns.map(turn => ({ ...turn.source, content: turn.contents.length > 1 ? memoryParagraph(turn.contents) : turn.contents[0] }));
}

export function messageMemorySources(messages: Array<{ id: string; storyMemories?: Array<{ kind: string; content: string }> }>): MemorySource[] {
  return messages.flatMap(message => (message.storyMemories ?? []).map(memory => ({ ...memory, sourceMessageId: message.id })));
}

/** Lossless compaction: identical complete records share a literal quote, while
 * every occurrence keeps its original sequence number. Distinct events, even
 * similar ones, are never paraphrased, truncated or merged by a language model.
 * Deriving the archive from originals avoids stale summaries after deletion,
 * regeneration, branching or import; there is no second copy to clean up. */
export function buildMemoryArchive(memories: Array<MemorySource | string>) {
  const sources = memoryTurns(memories)
    .filter((memory) => memory.content.trim()).map((memory, index) => ({ ...memory, number: index + 1 }));
  const batches: MemoryBatch[] = [];
  const archivedCount = Math.floor(sources.length / MEMORY_BATCH_SIZE) * MEMORY_BATCH_SIZE;
  const excerpt = (source: typeof sources[number]): MemoryExcerpt => ({
    content: source.content, sourceNumbers: [source.number], importance: source.importance ?? 3, kind: source.type ?? source.kind ?? "event",
  });
  for (let start = 0; start < archivedCount; start += MEMORY_BATCH_SIZE) {
    const originals = sources.slice(start, start + MEMORY_BATCH_SIZE);
    const excerpts: MemoryExcerpt[] = [];
    const known = new Map<string, MemoryExcerpt>();
    for (const source of originals) {
      const entry = excerpt(source);
      const key = JSON.stringify([entry.kind, entry.content]);
      const prior = known.get(key);
      if (prior) {
        prior.sourceNumbers.push(source.number);
        prior.importance = Math.max(prior.importance, entry.importance);
      } else { known.set(key, entry); excerpts.push(entry); }
    }
    const summary = memoryParagraph(excerpts.map(entry => entry.content + (entry.sourceNumbers.length > 1 ? `（第${entry.sourceNumbers.join("、")}轮均有记录）` : "")));
    batches.push({ number: batches.length + 1, digest: extractMemoryDigest(originals), fingerprint: JSON.stringify(originals.map(s => [s.sourceMessageId ?? "", s.content])), sourceIds: originals.flatMap(s => s.sourceMessageId ? [s.sourceMessageId] : []), originals: originals.map((source) => ({ number: source.number, content: source.content })), excerpts, summary });
  }
  const recent = sources.slice(archivedCount).map(excerpt);
  const excerpts = [...batches.flatMap((batch) => batch.excerpts), ...recent];
  const originalCharacters = sources.reduce((sum, source) => sum + source.content.length, 0);
  const compactedCharacters = excerpts.reduce((sum, entry) => sum + entry.content.length, 0);
  return { batches, recent, excerpts, totalCount: sources.length, archivedCount, originalCharacters, compactedCharacters };
}

function searchTerms(query: string): string[] {
  const terms = new Set<string>();
  const noise = new Set(["然后", "他们", "现在", "这个", "一下", "继续", "剧情", "人物", "一个", "已经", "没有", "什么", "怎么", "自己", "我们", "不要", "目前", "可以", "这里"]);
  for (const run of query.toLowerCase().slice(-1200).match(/[a-z0-9_-]{2,}|[\u4e00-\u9fff]{2,}/g) ?? []) {
    if (/^[a-z0-9_-]/.test(run)) terms.add(run);
    else {
      if (run.length <= 8) terms.add(run);
      for (let size = 2; size <= 4; size++) for (let i = 0; i + size <= run.length; i++) {
        const term = run.slice(i, i + size);
        if (!noise.has(term)) terms.add(term);
      }
    }
  }
  return Array.from(terms);
}

/** Bounded request context, separate from the complete local archive. */
export function buildMemoryContext(memories: Array<MemorySource | string>, query: string, budget = MEMORY_CONTEXT_BUDGET) {
  const archive = buildMemoryArchive(memories);
  const limit = Number.isFinite(budget) ? Math.max(0, Math.floor(budget)) : MEMORY_CONTEXT_BUDGET;
  const terms = searchTerms(query);
  const normalized = archive.excerpts.map((entry) => entry.content.toLowerCase());
  const counts = terms.map((term) => normalized.filter((content) => content.includes(term)).length);
  const ranked = archive.excerpts.map((entry, index) => {
    const content = normalized[index];
    const last = entry.sourceNumbers[entry.sourceNumbers.length - 1];
    const recent = last > archive.totalCount - RECENT_MEMORY_COUNT;
    const relevance = terms.reduce((score, term, index) => score + (content.includes(term) ? Math.log2(1 + archive.excerpts.length / Math.max(1, counts[index])) * term.length : 0), 0);
    return { entry, recent, last, score: relevance + entry.importance * 2 + (["fact", "relationship", "preference"].includes(entry.kind) ? 4 : 0) };
  }).sort((a, b) => Number(b.recent) - Number(a.recent) || (a.recent ? b.last - a.last : b.score - a.score || b.last - a.last));
  const render = (entry: MemoryExcerpt) => `〔原记忆${entry.sourceNumbers.join("、")}〕${entry.content}`;
  const selected: MemoryExcerpt[] = [];
  // Reserve enough space for the explanation and exact coverage counts below.
  let remaining = Math.max(0, limit - 220);
  for (const { entry } of ranked) {
    const size = render(entry).length + 1;
    if (size <= remaining) { selected.push(entry); remaining -= size; }
  }
  selected.sort((a, b) => a.sourceNumbers[0] - b.sourceNumbers[0]);
  const includedCount = selected.reduce((sum, entry) => sum + entry.sourceNumbers.length, 0);
  const omittedCount = archive.totalCount - includedCount;
  const header = `共${archive.totalCount}轮记忆，已按每10轮整理${archive.batches.length}组。本轮载入${includedCount}轮，未载入${omittedCount}轮。\n以下保留记忆原文；同轮零散记录合为一段。编号表示记录先后，不是故事日期。同文合并保留各次编号，不表示只发生一次或同时发生。当前状态优先于历史，未载入的内容不可猜测。`;
  const text = archive.totalCount && header.length <= limit
    ? [header, ...selected.map(render)].join("\n") : "";
  return { text, totalCount: archive.totalCount, archivedCount: archive.archivedCount, batchCount: archive.batches.length,
    includedCount, omittedCount, originalCharacters: archive.originalCharacters, compactedCharacters: archive.compactedCharacters, contextCharacters: text.length };
}

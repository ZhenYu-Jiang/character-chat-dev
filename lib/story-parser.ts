import { validStoryDelta, validStoryState, type StoryDelta, type StoryState, type StoryInputMode } from "./story-state";

export interface StoryStatusBar { location: string; atmosphere: string; time: string }
export interface StoryPanel { title: string; content: string }
export interface StoryNotepad { longTerm: string; shortTerm: string }
export interface ParsedStory {
  statusBar: StoryStatusBar | null;
  narrative: string;
  panels: StoryPanel[];
  notepad: StoryNotepad;
  delta: StoryDelta | null;
  format: "v1" | "legacy" | "plain";
  warning?: string;
}
export const STORY_MARKER = ":::story-state";
export function restoreStoryState(messages: Array<{ role: string; content: string; storyState?: StoryState; inputMode?: StoryInputMode }>, seed: StoryState): StoryState {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.role !== "assistant" || message.inputMode === "query") continue;
    if (validStoryState(message.storyState)) return message.storyState;
    const parsed = parseStoryResponse(message.content);
    if (parsed.format !== "legacy") continue;
    const state = structuredClone(seed);
    if (parsed.statusBar) state.scene = parsed.statusBar;
    state.legacyNotes = parsed.panels.filter((p) => !p.title.includes("记事本")).map((p) => `${p.title}\n${p.content}`).join("\n\n");
    return state;
  }
  return seed;
}
export function isStoryResponse(content: string): boolean {
  return content.includes(STORY_MARKER) || content.includes("custom-status-bar-ultra-compact") || content.includes("statusbar-container-yubai-v4");
}
function stripTags(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?\s*>|<\/(?:p|div|h[1-6]|li|summary|details)>/gi, "\n")
    .replace(/<[^>]*>/g, "").replace(/<[^>]*$/, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&(?:ldquo|rdquo);/g, '"').replace(/&(?:lsquo|rsquo);/g, "'").replace(/&mdash;/g, "—").replace(/&hellip;/g, "…").replace(/&middot;/g, "·").replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n").trim();
}
// Match the container's closing tag, not the last closing div in the entire response.
function blockAt(raw: string, start: number, tag: string) {
  const tags = new RegExp("<(/?)" + tag + "\\b[^>]*>", "gi");
  tags.lastIndex = start;
  let depth = 0;
  let match;
  while ((match = tags.exec(raw))) {
    depth += match[1] ? -1 : 1;
    if (depth === 0) return { start, end: tags.lastIndex, html: raw.slice(start, tags.lastIndex) };
  }
  return { start, end: raw.length, html: raw.slice(start) };
}
function blocks(raw: string, tag: string, className: string) {
  const opening = new RegExp("<" + tag + "\\b[^>]*class=[\"']([^\"']*)[\"'][^>]*>", "gi");
  const found = [];
  let match;
  while ((match = opening.exec(raw))) {
    if (match[1].split(/\s+/).includes(className)) found.push(blockAt(raw, match.index, tag));
  }
  return found;
}
function pickLine(plain: string, label: string) {
  return plain.match(new RegExp("【" + label + "】[：:]?[^\\S\\r\\n]*([^\\r\\n【]*)"))?.[1]?.trim() || "";
}
export function parseStoryResponse(input: string): ParsedStory {
  let raw = input.replace(/^\s*```(?:html)?\s*\n([\s\S]*?)\n```\s*$/, "$1");
  const result: ParsedStory = { statusBar: null, narrative: "", panels: [], notepad: { longTerm: "", shortTerm: "" }, delta: null, format: "plain" };
  const marker = raw.match(/(?:^|\n):::story-state[^\S\r\n]*(?:\r?\n|$)/);
  if (marker?.index !== undefined) {
    result.format = "v1";
    result.narrative = raw.slice(0, marker.index).trim();
    const payload = raw.slice(marker.index + marker[0].length);
    const end = payload.search(/(?:^|\n):::[^\S\r\n]*(?:\r?\n|$)/);
    if (end < 0) { result.warning = "状态信息未完整生成，已保留上一轮状态。"; return result; }
    try {
      const delta: unknown = JSON.parse(payload.slice(0, end).trim());
      // Some providers add blank scene placeholders. They carry no story facts;
      // ignore only empty strings outside the schema, then validate everything.
      if (delta && typeof delta === "object" && "scene" in delta && delta.scene && typeof delta.scene === "object" && !Array.isArray(delta.scene)) {
        const scene = delta.scene as Record<string, unknown>;
        for (const [key, value] of Object.entries(scene)) {
          if (!["location", "time", "atmosphere", "__proto__", "constructor", "prototype"].includes(key) && typeof value === "string" && !value.trim()) delete scene[key];
        }
      }
      // Accept inventory string lists without weakening validation of other fields.
      if (delta && typeof delta === "object" && "characters" in delta && Array.isArray(delta.characters)) {
        for (const character of delta.characters) {
          const fields = character && typeof character === "object" ? character.fields : null;
          if (fields && !Array.isArray(fields) && Array.isArray(fields.inventory) && fields.inventory.every((item: unknown) => typeof item === "string")) {
            fields.inventory = fields.inventory.map((item: string) => item.trim()).filter(Boolean).join("；");
          }
        }
      }
      if (!validStoryDelta(delta)) throw new Error("schema");
      result.delta = delta;
    } catch { result.warning = "状态信息格式不完整，已保留上一轮状态。"; }
    return result;
  }
  // Hide a marker split across streaming chunks; never expose incomplete metadata.
  for (let n = STORY_MARKER.length; n >= 1; n--) {
    if (raw.endsWith("\n" + STORY_MARKER.slice(0, n))) { raw = raw.slice(0, -n); break; }
  }
  const status = blocks(raw, "div", "custom-status-bar-ultra-compact")[0];
  const overview = blocks(raw, "div", "statusbar-container-yubai-v4")[0];
  if (!status && !overview) { result.narrative = raw.trim(); return result; }
  result.format = "legacy";
  if (status) {
    const plain = stripTags(status.html);
    result.statusBar = { location: pickLine(plain, "地点"), atmosphere: pickLine(plain, "环境氛围"), time: pickLine(plain, "时间") };
  }
  result.narrative = stripTags(raw.slice(status?.end ?? 0, overview?.start ?? raw.length));
  if (overview) {
    for (const block of blocks(overview.html, "details", "details-main-yubai")) {
      const summary = block.html.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
      if (summary?.index === undefined) continue;
      result.panels.push({ title: stripTags(summary[1]), content: stripTags(block.html.slice(summary.index + summary[0].length)) });
    }
    for (const block of blocks(overview.html, "details", "details-inner-yubai")) {
      const summary = block.html.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
      if (!summary) continue;
      const entry = blocks(block.html, "div", "notepad-entry").map((b) => stripTags(b.html)).join("\n");
      if (stripTags(summary[1]) === "长期记忆") result.notepad.longTerm = entry;
      if (stripTags(summary[1]) === "短期记忆") result.notepad.shortTerm = entry;
    }
  }
  return result;
}

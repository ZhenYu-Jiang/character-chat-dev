import { memoryParagraph } from "./memory-paragraph";

export type StoryInputMode = "story" | "settings" | "query";
export type StoryPacing = "guided" | "free";
export const storyModeLabels = { story: "推进剧情", settings: "修改设定", query: "询问／假设" } as const;
export interface StoryPreferences {
  minWords: number;
  maxWords: number;
  style: string;
  extraFields: string[];
  pacing?: StoryPacing;
  review?: boolean;
}
export const defaultStoryPreferences: StoryPreferences = {
  minWords: 1000, maxWords: 1500, style: "细腻、自然，重视人物行动与剧情衔接", extraFields: [], pacing: "guided", review: false,
};
export const characterFields = {
  location: "所在位置", mood: "情绪", thoughts: "内心想法", body: "身体状况", energy: "体力",
  form: "形态与体型", appearance: "当前外观", clothing: "穿着", action: "动作", posture: "姿势", inventory: "随身物品", relationships: "人物关系",
} as const;
export type CharacterField = keyof typeof characterFields;
export type CharacterStateFields = Partial<Record<CharacterField, string>>;
export interface InitialCharacterState { id: string; name: string; fields: CharacterStateFields }
export interface StoryCharacter {
  inventoryUncertain?: boolean;
  id: string;
  name: string;
  present: boolean;
  fields: Partial<Record<CharacterField, string>>;
  extras: Record<string, string>;
}
export interface StoryProfile { id: string; name: string; description: string }
export interface StoryMemory { kind: "event" | "fact" | "relationship"; content: string }
export interface StoryState {
  legacyNotes?: string;
  initialCharacters?: InitialCharacterState[];
  version: 1;
  scene: { location: string; atmosphere: string; time: string };
  characters: StoryCharacter[];
  worldNotes: string;
  profiles: StoryProfile[];
  recentEvents: string[];
}
export interface StoryDelta {
  version: 1;
  scene?: Partial<StoryState["scene"]>;
  characters?: Array<{ id: string; name?: string; present?: boolean; fields?: Partial<Record<CharacterField, string>>; extras?: Record<string, string> }>;
  worldNotes?: string;
  profiles?: StoryProfile[];
  recentEvents?: string[];
  memories?: StoryMemory[];
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function strings(value: unknown): value is string[] { return Array.isArray(value) && value.every((v) => typeof v === "string"); }
function stringMap(value: unknown): value is Record<string, string> {
  return object(value) && Object.entries(value).every(([k, v]) => !["__proto__", "constructor", "prototype"].includes(k) && typeof v === "string");
}
export function validCharacterFields(value: unknown): value is CharacterStateFields {
  return stringMap(value) && Object.keys(value).every((key) => Object.hasOwn(characterFields, key));
}

/** Reject invalid data as a unit so malformed output cannot overwrite a good snapshot. */
export function validStoryDelta(value: unknown): value is StoryDelta {
  if (!object(value) || value.version !== 1) return false;
  if (value.scene !== undefined && (!stringMap(value.scene) || Object.keys(value.scene).some((key) => !["location", "atmosphere", "time"].includes(key)))) return false;
  if (value.worldNotes !== undefined && typeof value.worldNotes !== "string") return false;
  if (value.characters !== undefined && (!Array.isArray(value.characters) || !value.characters.every((c) =>
    object(c) && typeof c.id === "string" && !!c.id.trim() && (c.name === undefined || typeof c.name === "string") &&
    (c.present === undefined || typeof c.present === "boolean") &&
    (c.fields === undefined || validCharacterFields(c.fields)) &&
    (c.extras === undefined || stringMap(c.extras))))) return false;
  if (value.profiles !== undefined && (!Array.isArray(value.profiles) || !value.profiles.every((p) => object(p) && typeof p.id === "string" && !!p.id && typeof p.name === "string" && typeof p.description === "string"))) return false;
  for (const entries of [value.characters, value.profiles]) {
    if (Array.isArray(entries) && new Set(entries.map((entry) => entry.id)).size !== entries.length) return false;
  }
  if (value.recentEvents !== undefined && !strings(value.recentEvents)) return false;
  if (value.memories !== undefined && (!Array.isArray(value.memories) || !value.memories.every((m) => object(m) && ["event", "fact", "relationship"].includes(String(m.kind)) && typeof m.content === "string"))) return false;
  return true;
}
export function validStoryState(value: unknown): value is StoryState {
  return validStoryDelta(value) && (!Object.hasOwn(value, "initialCharacters") || (Array.isArray((value as StoryState).initialCharacters) && (value as StoryState).initialCharacters!.every((c) => object(c) && typeof c.id === "string" && !!c.id && typeof c.name === "string" && validCharacterFields(c.fields)))) && (!Object.hasOwn(value, "legacyNotes") || typeof (value as StoryState).legacyNotes === "string") && object(value.scene) && ["location", "atmosphere", "time"].every((k) => typeof (value.scene as Record<string, unknown>)[k] === "string") &&
    typeof value.worldNotes === "string" && Array.isArray(value.profiles) && Array.isArray(value.recentEvents) &&
    Array.isArray(value.characters) && value.characters.every((c) => typeof c.name === "string" && typeof c.present === "boolean" && ((c as StoryCharacter).inventoryUncertain === undefined || typeof (c as StoryCharacter).inventoryUncertain === "boolean") && object(c.fields) && object(c.extras));
}
export function validStoryPreferences(value: unknown): value is StoryPreferences {
  return object(value) && Number.isInteger(value.minWords) && Number.isInteger(value.maxWords) &&
    (value.minWords as number) >= 100 && (value.maxWords as number) >= (value.minWords as number) && (value.maxWords as number) <= 10000 &&
    typeof value.style === "string" && strings(value.extraFields) && value.extraFields.length <= 12 &&
    (value.pacing === undefined || value.pacing === "guided" || value.pacing === "free") &&
    (value.review === undefined || typeof value.review === "boolean");
}
export function seedStoryState(world: { name: string; description: string } | undefined, roles: Array<{ id: string; name: string; systemPrompt: string; initialState?: CharacterStateFields }>): StoryState {
  const initialCharacters = roles.filter((r) => r.initialState && Object.values(r.initialState).some((value) => value?.trim())).map((r) => ({ id: r.id, name: r.name, fields: structuredClone(r.initialState!) }));
  return { version: 1, scene: { location: "", atmosphere: "", time: "" },
    characters: initialCharacters.map((c) => ({ ...structuredClone(c), present: true, extras: {} })),
    ...(initialCharacters.length ? { initialCharacters } : {}), recentEvents: [],
    worldNotes: world ? `${world.name}\n${world.description}` : "",
    profiles: roles.map((r) => ({ id: r.id, name: r.name, description: r.systemPrompt })) };
}
export function currentCharacterFields(character: StoryCharacter) {
  return character.inventoryUncertain ? { ...character.fields, inventory: "未明确" } : character.fields;
}

export function latestStoryState(messages: Array<{ storyState?: StoryState; inputMode?: StoryInputMode }>, seed: StoryState): StoryState {
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i].inputMode !== "query" && validStoryState(messages[i].storyState)) return messages[i].storyState!;
  return seed;
}
export function mergeStoryState(previous: StoryState, delta: StoryDelta | null, mode: StoryInputMode, extraFields: string[] = []): StoryState {
  const state: StoryState = structuredClone(previous);
  if (!delta || mode === "query") return state;
  const meaningful = (value: string) => !!value.trim() && !["未明确", "未知", "未变化", "同上"].includes(value.trim());
  for (const [key, value] of Object.entries(delta.scene ?? {})) if (meaningful(value)) state.scene[key as keyof StoryState["scene"]] = value;
  for (const patch of delta.characters ?? []) {
    let character = state.characters.find((c) => c.id === patch.id);
    const wasAbsent = character?.present === false;
    if (!character) {
      if (!patch.name?.trim()) continue;
      character = { id: patch.id, name: patch.name.trim(), present: patch.present ?? true, fields: {}, extras: {} };
      state.characters.push(character);
    }
    if (patch.present !== undefined) character.present = patch.present;
    if (patch.name?.trim() && mode === "settings") character.name = patch.name.trim();
    // Apply changes that happened before departure; freeze only subsequent off-scene turns.
    if (wasAbsent && !character.present && mode !== "settings") continue;
    for (const [key, value] of Object.entries(patch.fields ?? {})) {
      // Omitted inventory inherits; an explicit empty inventory clears the old items.
      if (key === "inventory" && !value.trim()) character.fields.inventory = "无";
      else if (meaningful(value) && (key !== "thoughts" || !missingThought(value))) character.fields[key as CharacterField] = value;
    }
    for (const [key, value] of Object.entries(patch.extras ?? {})) if (extraFields.includes(key) && meaningful(value)) character.extras[key] = value;
  }
  for (const character of state.characters) {
    const prior = previous.characters.find(c => c.id === character.id);
    const inventory = character.fields.inventory;
    if (!prior || !inventory || inventory === "无" || inventory !== prior.fields.inventory) {
      delete character.inventoryUncertain;
      continue;
    }
    const change = delta.characters?.find(c => c.id === character.id);
    const moved = (previous.scene.location && state.scene.location !== previous.scene.location) ||
      (prior.fields.location && character.fields.location !== prior.fields.location);
    const jumped = state.scene.time !== previous.scene.time && /次日|翌日|隔日|[天日周月年]后|多年|数月/.test(state.scene.time);
    if (mode === "settings" && change?.fields?.inventory && meaningful(change.fields.inventory)) delete character.inventoryUncertain;
    else if (mode === "story" && character.present && (moved || jumped)) character.inventoryUncertain = true;
  }
  if (delta.worldNotes?.trim() && (mode === "settings" || !state.worldNotes)) state.worldNotes = delta.worldNotes;
  for (const profile of delta.profiles ?? []) {
    const index = state.profiles.findIndex((p) => p.id === profile.id);
    if (index < 0) state.profiles.push(profile);
    else if (mode === "settings") state.profiles[index] = profile;
  }
  if (mode === "story" && delta.recentEvents?.length) {
    const events = [...state.recentEvents, ...delta.recentEvents].map((event) => event.trim()).filter(Boolean);
    state.recentEvents = events.filter((event, index) => events.lastIndexOf(event) === index).slice(-8);
  }
  return state;
}
export function storyMemoryDelta(delta: StoryDelta | null, mode: StoryInputMode): StoryMemory[] {
  if (mode !== "story") return [];
  const memories = (delta?.memories ?? []).filter(memory => memory.content.trim());
  const content = memoryParagraph(memories.map(memory => memory.content));
  if (!content) return [];
  return [{ kind: memories.every(memory => memory.kind === memories[0].kind) ? memories[0].kind : "event", content }];
}

export function missingThought(value?: string): boolean {
  return !value?.trim() || /^(?:本轮)?(?:未描写|未描述)(?:新[的]?)?(?:的)?(?:内心活动|想法)?[。.]?$/.test(value.trim());
}

export const dynamicCharacterFields = ["thoughts", "mood", "action"] as const;
/** Missing deltas preserve values, but must not imply those values were reviewed this turn. */
export function unreviewedCharacterFields(character: StoryCharacter, delta: StoryDelta | null) {
  if (!character.present) return [];
  const fields = delta?.characters?.find(patch => patch.id === character.id)?.fields;
  return dynamicCharacterFields.filter(key => character.fields[key]?.trim() &&
    (!fields?.[key]?.trim() || (key === "thoughts" && missingThought(fields[key])) || ["未知", "未明确", "未变化", "同上"].includes(fields[key]!.trim())));
}

/** Omission inherits inventory, but does not confirm it was checked this turn.
 * Empty strings explicitly clear the list and therefore count as reviewed. */
export function unreviewedInventory(character: StoryCharacter, delta: StoryDelta | null): boolean {
  const patch = delta?.characters?.find(update => update.id === character.id);
  if (!character.present && patch?.present !== false) return false;
  if (!character.fields.inventory?.trim()) return false;
  if (character.inventoryUncertain) return true;
  const value = patch?.fields?.inventory;
  return value === undefined || ["未知", "未明确", "未变化", "同上"].includes(value.trim());
}

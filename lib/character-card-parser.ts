import type { CharacterCard, Role, Scenario } from "./types";

export function parseCharacterCardJson(json: unknown): CharacterCard {
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("角色卡必须是 JSON 对象");
  const obj = json as Record<string, unknown>;
  if (obj.data !== undefined && (!obj.data || typeof obj.data !== "object" || Array.isArray(obj.data))) throw new Error("角色卡 data 格式无效");
  const data = (obj.data ?? obj) as Record<string, unknown>;

  return {
    name: String(data.name ?? ""),
    description: String(data.description ?? ""),
    personality: String(data.personality ?? ""),
    scenario: String(data.scenario ?? ""),
    first_mes: String(data.first_mes ?? ""),
    mes_example: String(data.mes_example ?? ""),
    creator_notes: String(data.creator_notes ?? ""),
    system_prompt: String(data.system_prompt ?? ""),
    post_history_instructions: String(data.post_history_instructions ?? ""),
    tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
    spec: String(obj.spec ?? "chara_card_v2"),
    spec_version: String(obj.spec_version ?? "2.0"),
  };
}

export function parseCharacterCardPng(buffer: ArrayBuffer): CharacterCard | null {
  if (buffer.byteLength < 8) return null;
  const view = new DataView(buffer);
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) {
    if (view.getUint8(i) !== signature[i]) return null;
  }

  let offset = 8;
  while (offset + 12 <= buffer.byteLength) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(
      view.getUint8(offset + 4),
      view.getUint8(offset + 5),
      view.getUint8(offset + 6),
      view.getUint8(offset + 7)
    );

    if (offset + 12 + length > buffer.byteLength) return null;
    if (type === "tEXt") {
      if (offset + 8 + length > buffer.byteLength) return null;
      const chunkData = new Uint8Array(buffer, offset + 8, length);
      let nullIndex = 0;
      while (nullIndex < length && chunkData[nullIndex] !== 0) nullIndex++;

      const keyword = new TextDecoder().decode(chunkData.slice(0, nullIndex));
      if (keyword === "chara" || keyword === "ccv3") {
        const base64Data = new TextDecoder().decode(chunkData.slice(nullIndex + 1));
        try {
          const jsonStr = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(base64Data), (c) => c.charCodeAt(0)));
          const json = JSON.parse(jsonStr);
          return parseCharacterCardJson(json);
        } catch {
          return null;
        }
      }
    }

    offset += 12 + length;
  }

  return null;
}

export function cardToRole(card: CharacterCard, worldId: string): Omit<Role, "id" | "createdAt" | "updatedAt"> {
  const promptParts = [card.system_prompt, card.description, card.personality].filter(Boolean);
  if (card.post_history_instructions) {
    promptParts.push(`[回复格式要求]\n${card.post_history_instructions}`);
  }

  return {
    worldId,
    name: card.name,
    avatar: "",
    systemPrompt: promptParts.join("\n\n"),
    description: card.creator_notes || card.description,
    tags: card.tags,
  };
}

export function cardToScenario(card: CharacterCard, worldId: string, roleId: string): Omit<Scenario, "id" | "createdAt" | "updatedAt"> | null {
  if (!card.first_mes) return null;
  return {
    worldId,
    roleId,
    name: "默认场景",
    description: card.scenario || "",
    firstMessage: card.first_mes,
    scenarioContext: card.scenario || "",
  };
}

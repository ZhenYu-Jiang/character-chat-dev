import type { StoryState } from "./story-state";

// Deliberately conservative: compare exact item labels separated by the documented
// semicolons, ignoring clearly labeled parenthesized storage locations. Never guess synonyms or
// infer ownership from narrative text. Only explicitly unique items are checked.
function inventoryItems(inventory = ""): Array<{ name: string; unique: boolean }> {
  return inventory.split(/[;；\n]/).map((entry) => {
    const label = entry.replace(/[（(]([^()（）]*)[）)]/g, (whole, description: string) => {
      const location = description.trim();
      // A bracket may identify a different key/model, e.g. 钥匙（仓库） vs
      // 钥匙（办公室）. Keep it unless it explicitly describes carrying position.
      return !/[,，;；]|已交|不再|丢失|遗失|原在|曾在/.test(location) &&
        /(?:口袋|内袋|衣袋|背包[内里中]|腰间|手中|手里|随身)[内里中]?$/.test(location) ? "" : whole;
    }).trim();
    const unique = /^唯一(?:的|一[把枚件份张封])?/.test(label);
    return { name: label.replace(/^唯一(?:的|一[把枚件份张封])?/, "").trim(), unique };
  }).filter((item) => !!item.name);
}

export function storyInventoryConflicts(previous: StoryState, next: StoryState): string[] {
  const uniqueNames = new Set([
    ...previous.characters, ...next.characters,
  ].flatMap((character) => inventoryItems(character.fields.inventory).filter((item) => item.unique).map((item) => item.name)));
  const owners = (state: StoryState, name: string) => state.characters.filter((character) =>
    inventoryItems(character.fields.inventory).some((item) => item.name === name));
  const issues: string[] = [];
  for (const name of Array.from(uniqueNames)) {
    const before = owners(previous, name);
    const after = owners(next, name);
    // Do not make an unrelated update impossible because an old snapshot was
    // already inconsistent. A newly duplicated item is always rejected.
    if (after.length > 1 && after.length > before.length) {
      issues.push(`唯一物品「${name}」同时出现在${after.map((character) => character.name).join("、")}的物品栏`);
    }
  }
  return issues;
}

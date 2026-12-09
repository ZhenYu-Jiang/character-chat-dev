/** Short chapter excerpts keep narrator knowledge and character dialogue in their original wording. */
export function chapterPassages(content: string): string[] {
  return (content.match(/[^。！？!?\n]+[。！？!?]*[”’」』]?/gu) ?? []).map(text => text.trim()).filter(Boolean);
}

const separator = "\n…\n";

export function selectChapterSummary(passages: string[], answer = ""): string {
  if (!passages.length) return "";
  let indexes: number[] = [];
  try {
    const picked: unknown = JSON.parse(answer.trim());
    if (Array.isArray(picked) && picked.length > 0 && picked.length <= 5 &&
        picked.every(n => Number.isInteger(n) && n >= 1 && n <= passages.length)) {
      indexes = [...new Set<number>(picked)].sort((a, b) => a - b).map(n => n - 1);
    }
  } catch { /* Use local excerpts if the model did not return valid references. */ }
  if (!indexes.length) indexes = [...new Set([0, Math.floor(passages.length / 2), passages.length - 1])];
  return indexes.map(i => passages[i].length <= 160 ? passages[i] : passages[i].slice(0, 150) + "…").join(separator);
}

export function chapterRecall(content: string, summary?: string): string {
  let position = 0;
  const backedByText = summary?.split(separator).every(part => {
    const excerpt = part.endsWith("…") ? part.slice(0, -1) : part;
    const index = content.indexOf(excerpt, position);
    if (!excerpt.trim() || index < 0) return false;
    position = index + excerpt.length;
    return true;
  });
  return backedByText && summary ? summary : selectChapterSummary(chapterPassages(content));
}

/** Join complete source statements without inventing transitions or cutting negations. */
export function memoryParagraph(contents: string[]): string {
  const unique = Array.from(new Set(contents.map(content => content.replace(/\s+/g, " ").trim()).filter(Boolean)));
  if (unique.length === 1) return unique[0];
  return unique.map(content => /[。！？.!?；;”」）)]$/.test(content) ? content : content + "。").join(" ");
}

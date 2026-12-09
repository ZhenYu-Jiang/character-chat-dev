/** Extract whole original sentences; preserve negation, plans, transfers and endings.
 * This is an extractive digest, not a claim that a model understood every important fact. */
export function extractMemoryDigest(originals: Array<{ number: number; content: string }>): string {
  const excerpts = new Map<string, number[]>();
  for (const entry of originals) {
    const sentences = entry.content.match(/[^。！？!?\n]+[。！？!?]?/g)?.map(s => s.trim()).filter(Boolean) ?? [entry.content];
    // Dialogue quotation boundaries and dependent pronouns need the whole paragraph.
    const dependent = /[“”「」]|(?:^|[。！？])\s*(?:但|却|不过|后来|其实|因此|所以|这|他|她|它)/.test(entry.content);
    const selected = sentences.length < 3 || dependent ? sentences : sentences.filter((sentence, i) =>
      i === sentences.length - 1 || /未|不|仍|只有|必须|禁止|约定|答应|取消|改期|交给|交回|放在|保管|获知|得知|不知道|秘密|身份|关系|\d/.test(sentence));
    const quote = selected.join("");
    excerpts.set(quote, [...(excerpts.get(quote) ?? []), entry.number]);
  }
  return Array.from(excerpts, ([quote, numbers]) => "〔原记忆" + numbers.join("、") + "〕" + quote).join(" ");
}

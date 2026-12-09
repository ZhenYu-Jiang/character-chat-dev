export interface ParsedSceneHeader {
  time: string;
  location: string;
  event: string;
}

export interface ParsedStatusBar {
  name: string;
  bodyStatus: string;
  innerThoughts: string;
  memo: string;
}

export interface ParsedResponse {
  sceneHeader: ParsedSceneHeader | null;
  narrative: string;
  statusBars: ParsedStatusBar[];
  memory: string;
  raw: string;
}

export function parseStructuredResponse(content: string): ParsedResponse {
  const result: ParsedResponse = {
    sceneHeader: null,
    narrative: "",
    statusBars: [],
    memory: "",
    raw: content,
  };

  // 清理 HTML 标签
  const clean = content.replace(/<[^>]*>/g, "");

  // ====== 解析时间/地点/事件 ======
  // 匹配 [时间：xxx]|[地点：xxx]|[事件：xxx]（允许跨行和变体符号）
  const headerBlock = clean.match(
    /\[时间[：:]\s*([^\]|]*?)\]\s*[|｜]?\s*\[地点[：:]\s*([^\]|]*?)\]\s*[|｜]?\s*\[事件[：:]\s*([^\]]*?)\]/
  );
  if (headerBlock) {
    result.sceneHeader = {
      time: headerBlock[1].trim(),
      location: headerBlock[2].trim(),
      event: headerBlock[3].trim(),
    };
  }

  // 分开匹配 [时间：xxx] [地点：xxx] [事件：xxx]
  if (!result.sceneHeader) {
    const timeM = clean.match(/\[时间[：:]\s*([^\]]*?)\]/);
    const locM = clean.match(/\[地点[：:]\s*([^\]]*?)\]/);
    const evtM = clean.match(/\[事件[：:]\s*([^\]]*?)\]/);
    if (timeM || locM || evtM) {
      result.sceneHeader = {
        time: timeM?.[1]?.trim() || "未知",
        location: locM?.[1]?.trim() || "未知",
        event: evtM?.[1]?.trim() || "",
      };
    }
  }

  // 纯文本：时间：xxx｜地点：xxx｜事件：xxx
  if (!result.sceneHeader) {
    const r = clean.match(/时间[：:]\s*(.+?)[|｜]\s*地点[：:]\s*(.+?)[|｜]\s*事件[：:]\s*(.+)/);
    if (r) {
      result.sceneHeader = { time: r[1].trim(), location: r[2].trim(), event: r[3].trim() };
    }
  }

  // 纯文本逐行：时间\nxxx\n地点\nxxx\n事件xxx（无分隔符）
  if (!result.sceneHeader) {
    const timeM = clean.match(/时间\s*\n\s*(.+?)(?=\n\s*地点)/);
    const locM = clean.match(/地点\s*\n\s*(.+?)(?=\n\s*事件)/);
    const evtM = clean.match(/事件\s*\n?\s*(.+?)(?=[\n\s]*\[|$)/);
    if (timeM || locM || evtM) {
      result.sceneHeader = {
        time: timeM?.[1]?.trim() || "未知",
        location: locM?.[1]?.trim() || "未知",
        event: evtM?.[1]?.trim() || "",
      };
    }
  }

  // ====== 解析角色状态栏 ======
  // 格式1: 🍀 角色名\n身体状态：xxx\n内心OS：xxx\n备忘录：xxx
  const sbRegex = /🍀\s*(.+?)(?:\s*状态栏)?\s*\n([\s\S]*?)(?=\n\s*🍀|\n\s*\[记忆|\n\s*记忆[：:]|$)/g;
  let sbM;
  while ((sbM = sbRegex.exec(clean)) !== null) {
    const name = sbM[1].trim();
    const block = sbM[2];
    if (name.includes("记忆")) continue;
    result.statusBars.push({
      name,
      bodyStatus: extractField(block, ["身体状态", "身体"]),
      innerThoughts: extractField(block, ["内心OS", "内心", "内心想法"]),
      memo: extractField(block, ["备忘录", "备忘"]),
    });
  }

  // 格式2: [身体：xxx]|[内心：xxx]|[备忘：xxx]
  if (result.statusBars.length === 0) {
    const inlineSbRegex = /\[身体[：:]\s*([^\]]+?)\]\s*\|\s*\[内心[：:]\s*([^\]]+?)\]\s*\|\s*\[备忘[：:]\s*([^\]]+?)\]/g;
    let inlineM;
    while ((inlineM = inlineSbRegex.exec(clean)) !== null) {
      result.statusBars.push({
        name: "角色",
        bodyStatus: inlineM[1].trim(),
        innerThoughts: inlineM[2].trim(),
        memo: inlineM[3].trim(),
      });
    }
  }

  // 格式3: 单独 [身体：xxx]、[内心：xxx]、[备忘：xxx]
  if (result.statusBars.length === 0) {
    const bodyM = clean.match(/\[身体[：:]\s*([^\]]+?)\]/);
    const innerM = clean.match(/\[内心[：:]\s*([^\]]+?)\]/);
    const memoM = clean.match(/\[备忘[：:]\s*([^\]]+?)\]/);
    if (bodyM || innerM || memoM) {
      result.statusBars.push({
        name: "角色",
        bodyStatus: bodyM?.[1]?.trim() || "",
        innerThoughts: innerM?.[1]?.trim() || "",
        memo: memoM?.[1]?.trim() || "",
      });
    }
  }

  // ====== 解析记忆 ======
  const memM = clean.match(/\[记忆[：:]\s*([^\]]*?)\]/);
  if (memM?.[1]?.trim()) result.memory = memM[1].trim();

  if (!result.memory) {
    const pm = clean.match(/(?:^|\n)\s*记忆[：:]\s*(.+)/);
    if (pm?.[1]?.trim()) result.memory = pm[1].trim();
  }

  // ====== 提取叙事正文 ======
  let narrative = clean;

  // 移除 [时间：...]|[地点：...]|[事件：...] 块
  narrative = narrative.replace(
    /\[时间[：:][^\]]*\]\s*[|｜]?\s*\[地点[：:][^\]]*\]\s*[|｜]?\s*\[事件[：:][^\]]*\]\s*/g,
    ""
  );
  narrative = narrative.replace(/\[时间[：:][^\]]*\]\s*/g, "");
  narrative = narrative.replace(/\[地点[：:][^\]]*\]\s*/g, "");
  narrative = narrative.replace(/\[事件[：:][^\]]*\]\s*/g, "");

  // 移除纯文本 header
  narrative = narrative.replace(/时间[：:].*[|｜]\s*地点[：:].*[|｜]\s*事件[：:].*\n?/g, "");

  // 移除状态栏
  narrative = narrative.replace(
    /🍀\s*.+?(?:状态栏)?\s*\n[\s\S]*?(?=\n\s*🍀|\n\s*\[记忆|\n\s*记忆[：:]|$)/g,
    ""
  );

  // 移除记忆
  narrative = narrative.replace(/\[记忆[：:][^\]]*\]\s*/g, "");
  narrative = narrative.replace(/(?:^|\n)\s*记忆[：:]\s*.+$/m, "");

  // 清理
  narrative = narrative.replace(/^---+\s*$/gm, "");
  narrative = narrative.replace(/\n{3,}/g, "\n\n").trim();

  result.narrative = narrative;
  return result;
}

function extractField(text: string, names: string[]): string {
  for (const name of names) {
    const m = text.match(new RegExp(name + "[：:]\\s*(.+)"));
    if (m?.[1]?.trim()) return m[1].trim();
  }
  return "";
}

export function isStructuredResponse(content: string): boolean {
  return (
    /\[时间[：:]/.test(content) ||
    /\[地点[：:]/.test(content) ||
    /🍀/.test(content) ||
    /\[记忆[：:]/.test(content) ||
    /时间[：:].*地点[：:]/.test(content)
  );
}

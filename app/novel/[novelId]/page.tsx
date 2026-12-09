"use client";

import { useReadingAnchor } from "@/lib/use-reading-anchor";
import FavoriteButton from "@/components/chat/favorite-button";
import UsageSummary from "@/components/chat/usage-summary";
import MessageComposer from "@/components/chat/message-composer";
import DraftStatus from "@/components/chat/draft-status";
import { useComposerDraft } from "@/lib/use-composer-draft";
import { matchLorebookEntries, buildLorebookContext } from "@/lib/lorebook-matcher";
import { DEFAULT_CONTEXT_BUDGET, estimateContextTokens } from "@/lib/context-budget";
import { chapterBasis, recentExcerpts, chapterPassages, selectChapterSummary } from "@/lib/novel-continuity";
import { createId } from "@/lib/ids";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { streamChat } from "@/lib/api-client";
import { useDeletion } from "@/components/deletion-provider";
import { db, withDataTransaction } from "@/lib/data-store";
import { useAppStore } from "@/lib/store";
import type { Novel, NovelChapter, World, Role } from "@/lib/types";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowLeft, Trash2, BookOpen, Wand2, RotateCcw,
  Check, Pencil, X, Download,
} from "lucide-react";

type PlotSegment = { startChapter: number; endChapter: number; title: string; description: string };

function readSegments(value?: string): PlotSegment[] {
  try {
    const parsed: unknown = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed.filter(segment => segment && Number.isInteger(segment.startChapter)
      && Number.isInteger(segment.endChapter) && typeof segment.title === "string" && typeof segment.description === "string") : [];
  } catch { return []; }
}

export default function NovelStoryPage() {
  const requestDeletion = useDeletion();
  const params = useParams();
  const router = useRouter();
  const novelId = params.novelId as string;
  const { settings } = useAppStore();

  const [novel, setNovel] = useState<Novel | null>(null);
  const [chapters, setChapters] = useState<NovelChapter[]>([]);
  useReadingAnchor(chapters);
  const [operation, setOperation] = useState<"chapter" | "save" | "outline" | null>(null);
  const isGenerating = operation === "chapter";
  const isSaving = operation === "save";
  const isGeneratingOutline = operation === "outline";
  const isBusy = operation !== null;
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const composer = useComposerDraft("novels", novelId);
  const input = composer.draft.text;
  const pending = composer.draft.chapter;
  const [editPending, setEditPending] = useState(false);
  const [stream, setStream] = useState("");
  const pendingContent = stream || pending?.content;
  const [worldInfo, setWorldInfo] = useState<{ world?: World; roles: Role[] }>({ roles: [] });
  const [settingsDraft, setSettingsDraft] = useState<Novel | null>(null);
  const [segmentDraft, setSegmentDraft] = useState<PlotSegment[] | null>(null);
  const [editingChapter, setEditingChapter] = useState<NovelChapter | null>(null);

  const busyRef = useRef(false);
  const requestRef = useRef<AbortController | null>(null);
  useEffect(() => () => requestRef.current?.abort(), []);

  const loadVersion = useRef(0);
  const load = useCallback(async () => {
    const version = loadVersion.current + 1;
    loadVersion.current = version;
    const n = await db.novels.get(novelId);
    if (version !== loadVersion.current) return;
    if (!n) { router.push("/novel"); return; }
    const [savedChapters, world, roles] = await Promise.all([
      db.novelChapters.where("novelId").equals(novelId).sortBy("chapterNumber"),
      n.worldId ? db.worlds.get(n.worldId) : undefined,
      !n.worldId ? [] : n.roleIds !== undefined
        ? Promise.all(n.roleIds.map(id => db.roles.get(id))).then(rows => rows.filter((row): row is Role => !!row && row.worldId === n.worldId))
        : db.roles.where("worldId").equals(n.worldId).toArray(),
    ]);
    if (version !== loadVersion.current) return;
    setChapters(savedChapters);
    setWorldInfo({ world, roles });
    setNovel(n);
  }, [novelId, router]);

  const readNovel = useCallback(() => {
    setError("");
    const pending = load();
    const version = loadVersion.current;
    void pending.catch(err => {
      if (loadVersion.current === version) setError(err instanceof Error ? err.message : "读取小说失败");
    });
  }, [load]);

  useEffect(() => {
    readNovel();
    return () => { loadVersion.current++; };
  }, [readNovel]);

  // ─────────── generate chapter ───────────
  async function doGenerate(userDirection?: string) {
    if (!novel || !settings || busyRef.current || !composer.ready) return;
    const chapterNum = Math.max(0, ...chapters.map((c) => c.chapterNumber)) + 1;
    if (chapterNum > novel.targetChapters) { setError("已完成目标章节，可在编辑设定中增加章节数后继续。"); return; }
    if (!settings.apiEndpoint.trim()) { setError("请先在设置中配置 API Endpoint。"); return; }
    setEditPending(false);
    const basis = chapterBasis(chapters);
    let received = "";
    let lastCheckpoint = 0;
    let loreNames: string[] = [];
    let omitted = 0;
    function checkpoint(content: string) {
      composer.update({ text: input.trim() === userDirection ? "" : input,
        chapter: { content, direction: userDirection ?? "", basis, number: chapterNum, loreNames, omitted } });
    }
    busyRef.current = true;
    const controller = new AbortController();
    requestRef.current = controller;
    setOperation("chapter"); setError(""); setNotice("");
    setStream("");

    const charInfo = [
      ...worldInfo.roles.map(role => `【${role.name}】\n${role.systemPrompt}`),
      novel.characters.trim() && `【本书角色补充，冲突处以本书设定为准】\n${novel.characters}`,
    ].filter(Boolean).join("\n\n");
    let worldText = novel.setting;
    if (worldInfo.world) worldText = `${worldInfo.world.name}: ${worldInfo.world.description}\n\n${novel.setting}`;

    const seg = readSegments(novel.plotSegments).find(s => chapterNum >= s.startChapter && chapterNum <= s.endChapter);
    const segNote = seg ? `\n【当前段落】${seg.title || `${seg.startChapter}-${seg.endChapter}章`}: ${seg.description}` : "";

    const isLast = chapterNum === novel.targetChapters;
    const endingNote = isLast ? "\n最后一章：在本章指令允许的范围内收束。用户指定了停笔点或要求暂留悬念时，在那里结束。" : "";
    const strictNote = novel.strictMode ? "【⚠严格模式】你必须严格按照设定创作，不允许任何偏离！\n\n" : "";

    const previousCount = chapters.length;
    const lastTail = chapters.length > 0 ? chapters[chapters.length - 1].content.slice(-500) : "开头";

    try {
      const entries = novel.worldId ? await matchLorebookEntries(novel.worldId, userDirection ?? "", lastTail) : [];
      loreNames = entries.map(entry => entry.name);
      const prompt = (excerpts: string) => `${strictNote}你是专业小说作家。全书大纲包含未来事件，只展开本章指令指定的那一段。已明确的事实写清楚，包括真实身份和化名的区别；人物只能依据自己见闻行动，读者知道的事不等于每个人都知道。

${novel.referenceText ? `【参考素材】\n${novel.referenceText.slice(0, 8000)}\n` : ""}
【世界观】${worldText}
【本章相关世界书资料，按人物认知使用】${buildLorebookContext(entries) || "无"}
【大纲】${novel.outline}
【角色】${charInfo}${segNote}${endingNote}
【每章目标字数】${novel.targetWordsPerChapter}字左右

【已写章节的正文摘录，省略号表示节选】（已写 ${chapters.length} 章，当前续写第 ${chapterNum}/${novel.targetChapters} 章）
${excerpts || (previousCount ? "前文摘录已省略，以最近结尾为准" : "即将开始")}

【上一章结尾,严格承接】
${lastTail}

${userDirection ? `【用户要求】${userDirection}` : ""}

请创作第${chapterNum}章，直接输出正文，不要标题。用户明确的“本章发生了什么”和“谁不知道这件事”须同时成立：可切到叙述者或知情人物，点明结果，再回到受限视角。省略过程时仍要交代结果。人物的真实身份、对外身份、当前外貌各自延续；冒用他人外貌不能擅自改成角色本来的面容或把明确设定写成传闻不实。本章明确的时间、因果、人物认知和停笔点优先于目标字数或全书收尾。到指定时刻立即停笔，不加次日、尾声、梦境预告或后续交代。需要展开时，在抵达停笔点之前写动作、对话和反应。`;

      const direction = userDirection || "续写下一章";
      const available = (settings.contextTokenBudget ?? DEFAULT_CONTEXT_BUDGET) - estimateContextTokens(prompt("") + direction) - 32;
      const excerpts = recentExcerpts(chapters, available);
      omitted = excerpts.omitted;
      const content = await streamChat({
        ...settings, signal: controller.signal,
        messages: [{ role: "system", content: prompt(excerpts.text) }, { role: "user", content: direction }],
        onChunk: content => {
          received = content;
          setStream(content);
          if (Date.now() - lastCheckpoint > 2000) {
            checkpoint(content);
            lastCheckpoint = Date.now();
          }
        },
      });
      controller.signal.throwIfAborted();
      checkpoint(content);
    } catch (err) {
      if (received) checkpoint(received);
      const retained = received ? "已收到的部分保留为待确认草稿。" : pending ? "原草稿已保留。" : "尚未生成章节内容。";
      if (controller.signal.aborted) setNotice("已停止生成。" + retained);
      else setError("生成失败：" + (err instanceof Error ? err.message : "未知错误") + "。" + retained);
    } finally { setStream(""); setOperation(null); busyRef.current = false; requestRef.current = null; }
  }

  // ─────────── confirm chapter ───────────
  async function confirmChapter() {
    if (!pending || !pendingContent?.trim() || !novel || busyRef.current || composer.status !== "saved") return;
    busyRef.current = true;
    setOperation("save"); setError(""); setNotice("");
    const controller = new AbortController();
    requestRef.current = controller;
    try {
      const passages = chapterPassages(pendingContent);
      let summary = selectChapterSummary(passages);
      if (settings && settings.generationMode !== "economy" && passages.length > 1) {
        try {
          const selection = await streamChat({ ...settings, signal: controller.signal, timeoutMs: 15000, temperature: 0.3, maxTokens: 150, messages: [{ role: "system", content: "选出本章最能交代关键事件、真实身份、各人物知道什么和尚未完成的计划的1至5个原句编号。优先选择主语明确的句子，必要时连选相邻句保留视角。只返回整数数组，如 [2,5]。" }, { role: "user", content: passages.map((line, i) => `${i + 1}. ${line}`).join("\n") }], onChunk: () => {} });
          summary = selectChapterSummary(passages, selection);
        } catch { /* Keep a local excerpt if summary generation fails. */ }
      }
      controller.signal.throwIfAborted();
      const now = new Date();
      await withDataTransaction("rw", async (db) => {
        const current = await db.novels.get(novelId);
        if (!current) throw new Error("小说已被删除，请返回小说列表");
        const existing = await db.novelChapters.where("novelId").equals(novelId).sortBy("chapterNumber");
        const chapterNum = Math.max(0, ...existing.map(c => c.chapterNumber)) + 1;
        if (JSON.stringify(current.composerDraft) !== JSON.stringify(composer.draft) ||
          chapterBasis(existing) !== pending.basis || chapterNum !== pending.number || chapterNum > current.targetChapters) {
          throw new Error("章节或草稿已变化，请先复制草稿，刷新核对后再生成");
        }
        await db.novelChapters.add({
          id: createId(), novelId, chapterNumber: chapterNum,
          title: `第 ${chapterNum} 章`, content: pendingContent,
          summary,
          wordCount: pendingContent.length, createdAt: now, updatedAt: now,
        });
        await db.novels.update(novelId, { updatedAt: now, composerDraft: { text: input, ending: "" } });
      });
      setEditPending(false);
      composer.acceptSaved({ text: input, ending: "" });
      setNotice("章节已保存。");
      await load();
    } catch (err) { if (!controller.signal.aborted) setError("保存失败：" + (err instanceof Error ? err.message : "未知错误") + "。草稿已保留，可重试保存。"); }
    finally { busyRef.current = false; setOperation(null); requestRef.current = null; }
  }

  // ─────────── AI 智能规划全书 ───────────
  async function aiPlanAll() {
    if (!settingsDraft || !settings || busyRef.current) return;
    const ref = settingsDraft.referenceText || settingsDraft.setting;
    if (!ref) { setError("请先填写参考素材或世界观。"); return; }
    busyRef.current = true;
    const controller = new AbortController();
    requestRef.current = controller;
    setOperation("outline"); setError(""); setNotice("");
    try {
      const raw = await streamChat({
          ...settings, signal: controller.signal, onChunk: () => {},
          messages: [{
            role: "system",
            content: `你是小说策划大师。**严格按照**下面的完整素材来规划创作计划，请通读全部内容后再输出，不要遗漏素材后半部分的信息。

请严格基于素材内容输出：
1. 素材中实际包含多少剧情内容，适合拆分为多少章
2. 按素材的事件顺序，把剧情分段，每段说清楚发生了什么
3. 素材中的所有角色，逐一提取设定（包括后期出现的角色）

按以下格式输出：

[章节规划]
建议章节数：XX（根据素材内容量估算）
每章建议字数：XXXX

[分段大纲]
段1：第X-Y章 | 标题
（素材中这一段发生了什么，不要编造）

段2：...
...

[角色设定]
角色1：姓名（素材中出现的名字）
- 外貌：素材中的描述
- 性格：素材中的描述
- 背景：素材中的描述
...`
          }, { role: "user", content: ref }],
          temperature: 0.4, maxTokens: settings.maxTokens,
      });
      if (!raw.trim()) throw new Error("AI 返回为空");

      // 解析章节规划
      const chMatch = raw.match(/建议章节数[：:]\s*(\d+)/);
      const wcMatch = raw.match(/每章建议字数[：:]\s*(\d+)/);
      const chapters = chMatch ? parseInt(chMatch[1]) : settingsDraft.targetChapters;
      const words = wcMatch ? parseInt(wcMatch[1]) : settingsDraft.targetWordsPerChapter;

      // 解析分段
      const segRegex = /段(\d+)[：:]\s*第(\d+)-(\d+)章\s*[|｜]\s*(.+?)\n([\s\S]*?)(?=段\d+[：:]|\[角色|$)/g;
      const segs: { startChapter: number; endChapter: number; title: string; description: string }[] = [];
      let m;
      while ((m = segRegex.exec(raw)) !== null) {
        segs.push({
          startChapter: parseInt(m[2]),
          endChapter: parseInt(m[3]),
          title: m[4].trim(),
          description: m[5].trim(),
        });
      }

      // 解析角色设定
      const charMatch = raw.match(/\[角色设定\][\s\S]*/);
      let characters = "";
      if (charMatch) characters = charMatch[0].replace(/\[角色设定\]\s*/, "").trim();

      // 提取大纲（分段描述合并）
      if (!segs.length || !Number.isFinite(chapters) || chapters < 1 || !Number.isFinite(words) || words < 1) throw new Error("规划格式不完整，原有设定已保留，请重试");
      const outline = segs.map(s => `第${s.startChapter}-${s.endChapter}章【${s.title}】\n${s.description}`).join("\n\n");

      controller.signal.throwIfAborted();
      setSettingsDraft({ ...settingsDraft, outline, characters: characters || settingsDraft.characters,
        targetChapters: chapters, targetWordsPerChapter: words, plotSegments: JSON.stringify(segs) });
      setNotice("规划已填入，点击「保存设定」后用于续写。");
    } catch (err) {
      if (controller.signal.aborted) setNotice("规划已停止，原有设定已保留。");
      else setError("规划失败：" + (err instanceof Error ? err.message : "未知错误"));
    } finally { setOperation(null); busyRef.current = false; requestRef.current = null; }
  }

  // ─────────── 导出 ───────────
  function handleExport() {
    if (!novel) return;
    const hdr = `${novel.title}\n\n【世界观】\n${novel.setting}\n\n【大纲】\n${novel.outline}\n\n【角色】\n${novel.characters}\n\n${"=".repeat(40)}\n\n`;
    const body = chapters.map(c => `${c.title}\n\n${c.content}\n\n${"-".repeat(30)}\n`).join("\n");
    const blob = new Blob([hdr + body], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${novel.title}.txt`; a.click();
    URL.revokeObjectURL(url);
  }

  // ─────────── UI ───────────
  if (!novel || novel.id !== novelId) return <div className="flex-1 flex items-center justify-center gap-2 text-gray-500">
    {error ? <><span role="alert">{error}</span><button onClick={readNovel}>重新读取</button></> : "加载中..."}
  </div>;

  return (
    <div className="flex-1 flex flex-col h-full">
      {/* header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 shrink-0">
        <div className="flex items-center gap-3">
          <Link href="/novel" className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg text-gray-500">
            <ArrowLeft size={18} />
          </Link>
          <BookOpen size={18} className="text-purple-500" />
          <div>
            <div className="font-medium text-sm text-gray-900 dark:text-gray-100">{novel.title}</div>
            <div className="text-xs text-gray-400">
              {chapters.length}/{novel.targetChapters} 章 · {chapters.reduce((a, c) => a + c.wordCount, 0)} 字
              {novel.strictMode && <span className="ml-2 text-amber-500">严格</span>}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {chapters.length > 0 && (
            <button onClick={handleExport} className="p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg" title="导出TXT">
              <Download size={16} />
            </button>
          )}
          <button disabled={isBusy} onClick={() => { setSettingsDraft(novel); setError(""); setNotice(""); }} className="p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg disabled:opacity-50" title="编辑设定">
            <Pencil size={16} />
          </button>
        </div>
      </div>

      {/* chapters */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {chapters.map((ch) => (
          <div key={ch.id} id={"passage-" + encodeURIComponent(ch.id)} className="conversation-row bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-4">
            <div className="flex items-center justify-between mb-2">
              <div className="font-medium text-sm text-purple-600 dark:text-purple-400">{ch.title}</div>
              <div className="flex items-center gap-1">
                <FavoriteButton row={ch} disabled={isBusy} onChange={favorite => setChapters(rows => rows.map(row => row.id === ch.id ? { ...row, favorite } : row))} />
                <button disabled={isBusy} onClick={() => setEditingChapter(ch)} className="text-gray-400 hover:text-blue-500" title="编辑"><Pencil size={13} /></button>
                <button disabled={isBusy} aria-label={`删除章节 ${ch.title}`} onClick={() => requestDeletion({ kind: "chapter", id: ch.id, label: ch.title }, async () => { if (editingChapter?.id === ch.id) setEditingChapter(null); await load(); })} className="text-red-400 hover:text-red-500" title="删除"><Trash2 size={13} /></button>
              </div>
            </div>
            <div className="story-narrative prose dark:prose-invert max-w-none">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{ch.content}</ReactMarkdown>
            </div>
          </div>
        ))}

        {/* pending */}
        {(pending || pendingContent) && (
          <div className="conversation-row bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 rounded-xl p-4">
            <div className="flex items-center justify-between mb-2">
              <div className="font-medium text-sm text-purple-600 dark:text-purple-400">{isGenerating ? "生成中" : "待确认"} · 第 {pending?.number ?? Math.max(0, ...chapters.map(c => c.chapterNumber)) + 1} 章</div>
              <div className="flex gap-1">
                <button type="button" disabled={isBusy} className="px-2 text-xs text-blue-600 dark:text-blue-400" onClick={() => setEditPending(value => !value)}>{editPending ? "预览" : "编辑草稿"}</button>
                <button disabled={isBusy} onClick={() => doGenerate(pending?.direction)} className="p-1.5 text-orange-500 hover:bg-orange-100 dark:hover:bg-orange-900/30 rounded-lg disabled:opacity-50" title="重写"><RotateCcw size={14} /></button>
                <button disabled={isBusy} onClick={() => { setEditPending(false); composer.update({ chapter: undefined }); setNotice(""); }} className="p-1.5 text-red-500 hover:bg-red-100 dark:hover:bg-red-900/30 rounded-lg disabled:opacity-50" title="丢弃草稿"><X size={14} /></button>
              </div>
            </div>
            {editPending && pending ? <textarea value={pending.content} disabled={isBusy} aria-label="编辑章节草稿"
              onChange={e => composer.update({ chapter: { ...pending, content: e.target.value } })}
              className="min-h-[42dvh] w-full resize-y rounded-lg border bg-transparent p-3 leading-8 dark:border-gray-700" />
              : <div className="story-narrative prose dark:prose-invert max-w-none"><ReactMarkdown remarkPlugins={[remarkGfm]}>{pendingContent ?? ""}</ReactMarkdown></div>}
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">世界书 · {pending?.loreNames.join("、") || "无匹配"} {pending?.omitted ? ` · 已按预算省略前 ${pending.omitted} 章摘录` : ""}</p>
            <div className="mt-3 pt-3 border-t border-purple-200 dark:border-purple-800 flex justify-end">
              <button disabled={isBusy || composer.status !== "saved" || !pendingContent?.trim()} onClick={confirmChapter} className="flex items-center gap-1 px-3 py-1.5 text-sm bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50">
                <Check size={14} /> {isSaving ? "保存中..." : "确认保留"}
              </button>
            </div>
          </div>
        )}

        {isGenerating && (
          <div className="text-center py-4 text-gray-400"><Wand2 size={20} className="animate-pulse mx-auto mb-1" />生成中...</div>
        )}
      </div>

      {/* input */}
      <div className="border-t border-gray-200 dark:border-gray-800 p-4 shrink-0">
        {error && <p role="alert" className="mb-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
        {notice && <p role="status" className="mb-2 text-sm text-gray-500 dark:text-gray-400">{notice}</p>}
        <UsageSummary />
        <MessageComposer value={input} onChange={text => composer.update({ text })}
          draftStatus={<DraftStatus ready={composer.ready} status={composer.status} error={composer.error} onRetry={composer.retry} />}
          onSend={() => doGenerate(input.trim())} busy={isBusy} disabled={!composer.ready || isBusy}
          onStop={isGenerating || isGeneratingOutline ? () => requestRef.current?.abort() : undefined}
          label="小说剧情要求" sendLabel="生成小说章节" placeholder={pending ? "输入新的要求会重写待确认章节…" : "输入本章剧情要求…"} />
        {composer.ready && chapters.length < novel.targetChapters && !isBusy && !pending && !pendingContent && (
          <div className="text-center mt-2">
            <button onClick={() => doGenerate()} className="text-xs text-gray-400 hover:text-gray-600">不输入直接生成下一章</button>
          </div>
        )}
      </div>

      {/* ─── settings modal ─── */}
      {settingsDraft && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-gray-900 rounded-xl p-5 max-w-lg w-full max-h-[85vh] overflow-y-auto">
            <h2 className="text-lg font-semibold mb-4 text-gray-900 dark:text-gray-100">编辑设定</h2>
            {(settingsDraft.referenceText?.trim() || settingsDraft.setting.trim()) && (
              <button onClick={aiPlanAll} disabled={isBusy}
                className="w-full mb-4 flex items-center justify-center gap-2 px-4 py-3 bg-gradient-to-r from-purple-600 to-pink-500 text-white rounded-xl hover:from-purple-700 hover:to-pink-600 disabled:opacity-50 text-sm font-medium">
                <Wand2 size={16} />
                {isGeneratingOutline ? "AI 正在规划..." : "AI 一键规划全书（章节·分段·角色）"}
              </button>
            )}
            {isGeneratingOutline && <button onClick={() => requestRef.current?.abort()} className="mb-3 rounded-lg bg-red-600 px-3 py-2 text-sm text-white">停止规划</button>}
            {error && <p role="alert" className="mb-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
            {notice && <p role="status" className="mb-3 text-sm text-gray-500 dark:text-gray-400">{notice}</p>}
            <fieldset disabled={isBusy} className="space-y-3">
              <Field label="世界观/设定" value={settingsDraft.setting} onChange={v => setSettingsDraft({ ...settingsDraft, setting: v })} />
              <Field label="故事大纲" value={settingsDraft.outline} onChange={v => setSettingsDraft({ ...settingsDraft, outline: v })} />
              <Field label="角色设定" value={settingsDraft.characters} onChange={v => setSettingsDraft({ ...settingsDraft, characters: v })} />
              <Field label="参考素材" value={settingsDraft.referenceText || ""} onChange={v => setSettingsDraft({ ...settingsDraft, referenceText: v })} small />
              <div className="flex items-center gap-2">
                <div className="flex-1">
                  <label className="text-xs text-gray-500">章节数</label>
                  <input type="number" value={settingsDraft.targetChapters || ""} onChange={e => setSettingsDraft({ ...settingsDraft, targetChapters: Number(e.target.value) })} min={1}
                    className="w-full px-2 py-1 border rounded bg-white dark:bg-gray-800 text-sm" />
                </div>
                <div className="flex-1">
                  <label className="text-xs text-gray-500">字/章</label>
                  <input type="number" value={settingsDraft.targetWordsPerChapter || ""} onChange={e => setSettingsDraft({ ...settingsDraft, targetWordsPerChapter: Number(e.target.value) })} min={100}
                    className="w-full px-2 py-1 border rounded bg-white dark:bg-gray-800 text-sm" />
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={settingsDraft.strictMode || false} onChange={(event) => setSettingsDraft({ ...settingsDraft, strictMode: event.target.checked })} className="rounded" />
                <span className="text-sm">严格模式（强制AI遵循设定）</span>
              </label>
              <button onClick={() => { setSegmentDraft(readSegments(settingsDraft.plotSegments)); }} className="text-sm text-purple-600 hover:underline">剧情分段设定 →</button>
            </fieldset>
            <div className="flex justify-end pt-4">
              <button disabled={isBusy} onClick={() => { setSettingsDraft(null); setNotice(""); setError(""); }} className="px-4 py-2 text-sm">取消</button>
              <button disabled={isBusy} onClick={saveSettings} className="px-4 py-2 text-sm bg-purple-600 text-white rounded-lg">保存设定</button>
            </div>
          </div>
        </div>
      )}

      {/* ─── segments modal ─── */}
      {segmentDraft && settingsDraft && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4">
          <div className="bg-white dark:bg-gray-900 rounded-xl p-5 max-w-lg w-full max-h-[80vh] overflow-y-auto">
            <h2 className="text-lg font-semibold mb-4">剧情分段</h2>
            {segmentDraft.map((seg, i) => (
              <div key={i} className="p-3 bg-gray-50 dark:bg-gray-800 rounded-lg mb-2">
                <div className="flex items-center gap-2 mb-2">
                  <input type="number" value={seg.startChapter} onChange={e => { setSegmentDraft(segmentDraft.map((item, index) => index === i ? { ...item, startChapter: +e.target.value || 1 } : item)); }} className="w-16 px-2 py-1 border rounded text-sm" />
                  <span>-</span>
                  <input type="number" value={seg.endChapter} onChange={e => { setSegmentDraft(segmentDraft.map((item, index) => index === i ? { ...item, endChapter: +e.target.value || 1 } : item)); }} className="w-16 px-2 py-1 border rounded text-sm" />
                  <span>章</span>
                  <button onClick={() => setSegmentDraft(segmentDraft.filter((_, j) => j !== i))} className="ml-auto text-red-500"><Trash2 size={14} /></button>
                </div>
                <input type="text" value={seg.title} onChange={e => { setSegmentDraft(segmentDraft.map((item, index) => index === i ? { ...item, title: e.target.value } : item)); }} placeholder="标题" className="w-full px-2 py-1 border rounded text-sm mb-1" />
                <textarea value={seg.description} onChange={e => { setSegmentDraft(segmentDraft.map((item, index) => index === i ? { ...item, description: e.target.value } : item)); }} placeholder="描述" rows={2} className="w-full px-2 py-1 border rounded text-sm resize-none" />
              </div>
            ))}
            <button onClick={() => setSegmentDraft([...segmentDraft, { startChapter: 1, endChapter: 5, title: "", description: "" }])} className="w-full py-2 text-sm border border-dashed rounded-lg text-gray-500">+ 添加段</button>
            <div className="flex justify-end gap-2 pt-4">
              <button onClick={() => setSegmentDraft(null)} className="px-4 py-2 text-sm text-gray-600">取消</button>
              <button onClick={() => { setSettingsDraft({ ...settingsDraft, plotSegments: JSON.stringify(segmentDraft) }); setSegmentDraft(null); }} className="px-4 py-2 text-sm bg-purple-600 text-white rounded-lg">应用分段</button>
            </div>
          </div>
        </div>
      )}

      {/* ─── edit chapter modal ─── */}
      {editingChapter && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-gray-900 rounded-xl p-5 max-w-2xl w-full max-h-[80vh] overflow-y-auto">
            <h2 className="text-lg font-semibold mb-4">编辑 {editingChapter.title}</h2>
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <div className="space-y-3">
              <div>
                <label className="text-xs text-gray-500">标题</label>
                <input type="text" value={editingChapter.title}
                  onChange={e => setEditingChapter({ ...editingChapter, title: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg bg-white dark:bg-gray-800 text-sm" />
              </div>
              <div>
                <label className="text-xs text-gray-500">内容</label>
                <textarea value={editingChapter.content}
                  onChange={e => setEditingChapter({ ...editingChapter, content: e.target.value })}
                  rows={16} className="w-full px-3 py-2 border rounded-lg bg-white dark:bg-gray-800 text-sm resize-none font-mono" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-4">
              <button onClick={() => setEditingChapter(null)} className="px-4 py-2 text-sm text-gray-600">取消</button>
              <button onClick={async () => {
                try {
                  await withDataTransaction("rw", async db => {
                    const saved = await db.novelChapters.get(editingChapter.id);
                    if (!saved) throw new Error("章节已删除，请返回列表");
                    const previous = chapters.find(ch => ch.id === saved.id);
                    if (saved.content !== previous?.content || saved.title !== previous?.title) throw new Error("章节已在其他页面修改，请刷新后重试");
                    await db.novelChapters.update(saved.id, { title: editingChapter.title, content: editingChapter.content,
                      ...(saved.content !== editingChapter.content ? { summary: selectChapterSummary(chapterPassages(editingChapter.content)), keyEvents: [] } : {}),
                      wordCount: editingChapter.content.length, updatedAt: new Date() });
                    await db.novels.update(novelId, { updatedAt: new Date() });
                  });
                  setEditingChapter(null); await load();
                } catch (err) { setError(err instanceof Error ? err.message : "保存章节失败，请重试"); }
              }} className="px-4 py-2 text-sm bg-purple-600 text-white rounded-lg">保存</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  // ─────────── helpers ───────────
  async function saveSettings() {
    if (!novel || !settingsDraft || busyRef.current) return;
    if (!Number.isSafeInteger(settingsDraft.targetChapters) || settingsDraft.targetChapters < 1 ||
        !Number.isSafeInteger(settingsDraft.targetWordsPerChapter) || settingsDraft.targetWordsPerChapter < 100) {
      setError("章节数至少为 1，每章字数至少为 100，请填写整数。"); return;
    }
    const segments = readSegments(settingsDraft.plotSegments);
    if (segments.some(s => s.startChapter < 1 || s.endChapter < s.startChapter)) {
      setError("请检查剧情分段，结束章不能早于开始章，章节从 1 开始。"); return;
    }
    busyRef.current = true; setOperation("save"); setError("");
    try {
      const updated = await withDataTransaction("rw", async tx => {
        const current = await tx.novels.get(novelId);
        if (!current) throw new Error("小说已删除，请返回列表");
        const keys = ["setting", "outline", "characters", "referenceText", "strictMode", "targetChapters", "targetWordsPerChapter", "plotSegments"] as const;
        const changed = keys.filter(key => settingsDraft[key] !== novel[key]);
        if (changed.some(key => current[key] !== novel[key] && current[key] !== settingsDraft[key])) {
          throw new Error("其他页面已修改同一项设定，请先保留你的文字，再刷新核对。");
        }
        if (!changed.length) return current;
        const next = { ...current, ...Object.fromEntries(changed.map(key => [key, settingsDraft[key]])), updatedAt: new Date() };
        await tx.novels.put(next);
        return next;
      });
      setNovel(updated); setSettingsDraft(null); setNotice("设定已保存。");
    } catch (err) { setError(err instanceof Error ? err.message : "保存失败，请重试"); }
    finally { busyRef.current = false; setOperation(null); }
  }
}

function Field({ label, value, onChange, extra, small }: {
  label: string; value: string; onChange: (v: string) => void; extra?: React.ReactNode; small?: boolean;
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{label}</label>
        {extra}
      </div>
      <textarea aria-label={label} value={value} onChange={e => onChange(e.target.value)} rows={small ? 2 : 3}
        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm resize-none" />
    </div>
  );
}

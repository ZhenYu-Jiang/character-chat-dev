"use client";

import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { parseStoryResponse } from "@/lib/story-parser";
import { characterFields, mergeStoryState, seedStoryState, unreviewedCharacterFields, unreviewedInventory, type StoryState, type StoryCharacter, type CharacterField } from "@/lib/story-state";
import type { MemorySource } from "@/lib/story-memory";
import type { StoryReview } from "@/lib/story-review-types";
import MemoryArchive from "./memory-archive";

interface Props { content: string; snapshot?: StoryState; memories?: Array<MemorySource | string>; warning?: string; pending?: boolean; review?: StoryReview }
export default function StoryMessage({ content, snapshot, memories, warning, pending, review }: Props) {
  const [notebookOpen, setNotebookOpen] = useState(false);
  const story = useMemo(() => parseStoryResponse(content), [content]);
  const unconfirmed = !!warning || !!story.warning || review?.status === "failed";
  const appliedDelta = unconfirmed ? null : story.delta;
  const state = snapshot ?? (appliedDelta ? mergeStoryState(seedStoryState(undefined, []), appliedDelta, "story") : undefined);
  const scene = state?.scene ?? story.statusBar;
  const present = state?.characters.filter((c) => c.present) ?? [];
  const absent = state?.characters.filter((c) => !c.present) ?? [];
  const notebook = memories ?? (unconfirmed ? [] : story.delta?.memories?.map((m) => m.content)) ?? [];
  const inventoryFreshness = (character: StoryCharacter) => !pending && !unconfirmed && unreviewedInventory(character, appliedDelta)
    ? <span className="ml-1 text-amber-600 dark:text-amber-400">{character.inventoryUncertain ? "（转场前记录，当前携带情况待核对）" : "（沿用上次记录，本轮未核对）"}</span> : null;
  const freshness = (character: StoryCharacter, key: CharacterField) => !pending && unreviewedCharacterFields(character, appliedDelta).some(field => field === key)
    ? <span className="ml-1 text-amber-600 dark:text-amber-400">（上次记录，本轮未更新）</span> : null;
  return <div className="space-y-4 min-w-0 break-words">
    {!pending && (warning || story.warning) && <p role="status" className="text-xs text-amber-600 dark:text-amber-400">{warning || story.warning}</p>}
    {!pending && review?.status === "passed" && <p className="text-xs text-gray-500">已完成剧情校对</p>}
    {!pending && review?.status === "corrected" && <details className="text-xs text-gray-500"><summary className="cursor-pointer text-blue-600 dark:text-blue-400">已校对并修正 {review.changes.length} 项</summary><ul className="mt-2 list-disc pl-4 space-y-1">{review.changes.map((change, index) => <li key={index}>{change}</li>)}</ul></details>}
    {scene && Object.values(scene).some(Boolean) && <div className="story-status-bar">
      {([['time', '时间'], ['location', '地点'], ['atmosphere', '环境氛围']] as const).map(([key, label]) => <div key={key} className="story-status-item"><span className="story-status-label">{label}</span><span>{scene[key] || '未明确'}</span></div>)}
    </div>}
    {story.narrative && <div className="story-narrative prose dark:prose-invert max-w-none"><ReactMarkdown remarkPlugins={[remarkGfm]}>{story.narrative}</ReactMarkdown></div>}
    {state && <>
      {present.length > 0 && <section aria-label="在场人物状态" className="space-y-2">
        <h3 className="text-xs font-semibold text-gray-500">在场人物 · {pending ? '沿用上一轮，完成后更新' : unconfirmed ? '上次已确认状态' : '本轮结束时'}</h3>
        {present.map((character) => <article key={character.id} className="rounded-xl border border-blue-100 bg-blue-50/40 p-3 dark:border-blue-900 dark:bg-blue-950/20">
          <div className="font-semibold text-sm">{character.name}</div>
          <div className="mt-2 grid gap-1 text-xs text-gray-600 dark:text-gray-300">
            <p><span className="text-gray-400">位置：</span>{character.fields.location || '未明确'}</p>
            <p><span className="text-gray-400">情绪：</span>{character.fields.mood || '未明确'}{freshness(character, 'mood')}</p>
            <p><span className="text-gray-400">行动：</span>{character.fields.action || '未明确'}{freshness(character, 'action')}</p>
            {!pending && !unconfirmed && (!character.fields.thoughts || unreviewedCharacterFields(character, appliedDelta).includes('thoughts'))
              ? <div><p><span className="text-gray-400">想法：</span>本轮未描写</p>
                  {character.fields.thoughts && <details><summary className="cursor-pointer text-gray-500">上次记录的想法</summary><p>{character.fields.thoughts}</p></details>}</div>
              : <p><span className="text-gray-400">想法：</span>{character.fields.thoughts || '未明确'}</p>}
            <p className="whitespace-pre-wrap"><span className="text-gray-400">随身物品：</span>{character.fields.inventory || '未明确'}{inventoryFreshness(character)}</p>
          </div>
          <details className="mt-2 text-xs"><summary className="cursor-pointer text-blue-600 dark:text-blue-400">详细状态</summary>
            <dl className="mt-2 grid gap-2">{Object.entries(characterFields).filter(([key]) => !['location', 'mood', 'action', 'thoughts', 'inventory'].includes(key)).map(([key, label]) => <div key={key}><dt className="text-gray-400">{label}</dt><dd className="whitespace-pre-wrap">{character.fields[key as keyof typeof characterFields] || '未明确'}</dd></div>)}
              {Object.entries(character.extras).map(([key, value]) => <div key={key}><dt className="text-gray-400">{key}</dt><dd className="whitespace-pre-wrap">{value}</dd></div>)}
            </dl>
          </details>
        </article>)}
      </section>}
      {absent.length > 0 && <details className="story-panel"><summary className="story-panel-summary">离场人物 · 最后已知状态（{absent.length}）</summary><div className="story-panel-content space-y-3">{absent.map((c) => <div key={c.id}><strong>{c.name}</strong><dl className="mt-1 space-y-1">{Object.entries(c.fields).map(([key, value]) => <div key={key}><dt className="inline text-gray-400">{characterFields[key as keyof typeof characterFields]}：</dt><dd className="inline">{value}{key === 'inventory' && inventoryFreshness(c)}</dd></div>)}</dl></div>)}</div></details>}
      <details className="story-panel"><summary className="story-panel-summary">设定资料</summary><div className="story-panel-content space-y-3">
        <div><h4 className="font-medium">世界背景</h4><p className="whitespace-pre-wrap">{state.worldNotes || '未明确'}</p></div>
        {state.profiles.map((profile) => <div key={profile.id}><h4 className="font-medium">{profile.name}</h4><p className="whitespace-pre-wrap">{profile.description}</p></div>)}
        {!!state.initialCharacters?.length && <details><summary className="cursor-pointer text-gray-500">开局人物状态（历史参考）</summary><div className="mt-2 space-y-2">{state.initialCharacters.map((character) => <div key={character.id}><strong>{character.name}</strong><dl>{Object.entries(character.fields).map(([key, value]) => <div key={key}><dt className="inline text-gray-400">{characterFields[key as keyof typeof characterFields]}：</dt><dd className="inline whitespace-pre-wrap">{value}</dd></div>)}</dl></div>)}</div></details>}
        {state.legacyNotes && <details><summary className="cursor-pointer text-gray-500">旧记录资料（以当前明确设定为准）</summary><p className="whitespace-pre-wrap">{state.legacyNotes}</p></details>}
      </div></details>
      <details className="story-panel" onToggle={(event) => setNotebookOpen(event.currentTarget.open)}><summary className="story-panel-summary">记事本</summary><div className="story-panel-content space-y-3">
        <div><h4 className="font-medium mb-1">近期已发生事件</h4>{state.recentEvents.length ? <ul className="list-disc pl-4 space-y-1">{state.recentEvents.map((event, i) => <li key={i}>{event}</li>)}</ul> : <p className="text-gray-400">暂无记录</p>}</div>
        <div><h4 className="font-medium mb-1">本剧情线长期记忆（截至此轮）</h4>{notebookOpen && <MemoryArchive memories={notebook} />}</div>
      </div></details>
    </>}
    {!state && story.panels.map((panel, i) => <details key={i} className="story-panel" open={i === 0 && !panel.title.includes('记事本')}>
      <summary className="story-panel-summary">{panel.title}</summary>
      <div className="story-panel-content whitespace-pre-wrap">{panel.title.includes('记事本') ? <>
        <h4 className="font-medium">长期记忆</h4><p>{story.notepad.longTerm || '暂无记录'}</p>
        <h4 className="mt-2 font-medium">近期事件</h4><p>{story.notepad.shortTerm || '暂无记录'}</p>
      </> : panel.content}</div>
    </details>)}
  </div>;
}

"use client";

import { useEffect, useState } from "react";
import { validStoryPreferences, type StoryInputMode, type StoryPreferences } from "@/lib/story-state";

interface Props {
  mode: StoryInputMode;
  onModeChange: (mode: StoryInputMode) => void;
  preferences: StoryPreferences;
  onPreferencesChange: (preferences: StoryPreferences) => void;
  disabled?: boolean;
  hideMode?: boolean;
}
export default function StoryControls({ mode, onModeChange, preferences, onPreferencesChange, disabled, hideMode }: Props) {
  const [draft, setDraft] = useState(preferences);
  const [extras, setExtras] = useState(preferences.extraFields.join("，"));
  const [error, setError] = useState("");
  useEffect(() => { setDraft(preferences); setExtras(preferences.extraFields.join("，")); }, [preferences]);
  function save() {
    const value = { ...draft, extraFields: Array.from(new Set(extras.split(/[,，\n]/).map((v) => v.trim()).filter(Boolean))) };
    if (!validStoryPreferences(value)) { setError("篇幅需为 100–10000 的整数，上限不小于下限；扩展字段最多 12 个。"); return; }
    setError(""); onPreferencesChange(value);
  }
  return <div className="shrink-0 border-t border-gray-200 dark:border-gray-800 px-4 py-2 text-xs">
    {!hideMode && <div className="flex flex-wrap items-center gap-2">
      <StoryModeSwitch mode={mode} onModeChange={onModeChange} disabled={disabled} />
      <span className="text-gray-500">{mode === 'query' ? '只作回答，不改变剧情、人物状态或记忆' : mode === 'settings' ? '只调整当前剧情线，不续写、不新增事件记忆' : `第三人称 · ${preferences.pacing === 'free' ? '自由续写' : '跟随指令'} · 正文约 ${preferences.minWords}–${preferences.maxWords} 字`}</span>
    </div>}
    <details className="mt-2">
      <summary className="cursor-pointer text-gray-500">创作偏好与扩展字段</summary>
      <div className="mt-2 grid gap-3 rounded-lg bg-gray-50 dark:bg-gray-900 p-3">
        <label>剧情推进方式<select aria-label="剧情推进方式" value={draft.pacing ?? 'guided'} disabled={disabled} onChange={(event) => setDraft({ ...draft, pacing: event.target.value as 'guided' | 'free' })} className="ml-2 rounded border bg-white dark:bg-gray-800 p-1"><option value="guided">跟随指令</option><option value="free">自由续写</option></select></label>
        <div className="flex flex-wrap gap-3">
          <label>正文下限 <input aria-label="正文下限" className="w-20 rounded border bg-transparent p-1" type="number" min={100} max={10000} value={draft.minWords} disabled={disabled} onChange={(e) => setDraft({ ...draft, minWords: Number(e.target.value) })} /></label>
          <label>正文上限 <input aria-label="正文上限" className="w-20 rounded border bg-transparent p-1" type="number" min={100} max={10000} value={draft.maxWords} disabled={disabled} onChange={(e) => setDraft({ ...draft, maxWords: Number(e.target.value) })} /></label>
        </div>
        <label>文风偏好<input className="mt-1 w-full rounded border bg-transparent p-2" value={draft.style} disabled={disabled} onChange={(e) => setDraft({ ...draft, style: e.target.value })} /></label>
        <label>扩展状态字段（逗号分隔，留空关闭）<input className="mt-1 w-full rounded border bg-transparent p-2" placeholder="例如：装备耐久、魔力" value={extras} disabled={disabled} onChange={(e) => setExtras(e.target.value)} /></label>
        <label className="flex items-start gap-2"><input type="checkbox" aria-label="回复后校对" checked={draft.review === true} disabled={disabled} onChange={(event) => setDraft({ ...draft, review: event.target.checked })} /><span>回复后校对（试用）<span className="block text-gray-500">默认关闭。开启后每轮剧情增加一次模型请求，沿用当前思考模式。辅助校对仍可能漏判或误改；修正说明随回复展示。</span></span></label>
        <p className="text-gray-500">本轮明确的篇幅要求优先。若长回复经常中断，可在 API 设置中调高 Max Tokens。</p>
        {error && <p role="alert" className="text-red-600">{error}</p>}
        <button type="button" disabled={disabled} onClick={save} className="justify-self-start rounded bg-blue-600 px-3 py-1.5 text-white">应用到当前剧情</button>
      </div>
    </details>
  </div>;
}

export function StoryModeSwitch({mode,onModeChange,disabled}: Pick<Props, "mode" | "onModeChange" | "disabled">) {
  return <div role="group" aria-label="输入类型" className="flex gap-1 text-xs rounded-lg bg-gray-100 dark:bg-gray-800 p-1">
        {([['story', '推进剧情'], ['query', '询问／假设'], ['settings', '修改设定']] as const).map(([value, label]) => <button key={value} type="button" disabled={disabled} aria-pressed={mode === value} onClick={() => onModeChange(value)} className={`rounded-md px-2.5 py-1.5 ${mode === value ? 'bg-blue-600 text-white' : 'text-gray-600 dark:text-gray-300'}`}>{label}</button>)}
      </div>;
}

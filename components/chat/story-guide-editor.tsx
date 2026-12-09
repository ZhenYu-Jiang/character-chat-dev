"use client";

import { useState } from "react";
import { emptyStoryGuide, guideLimits, hasStoryGuide, safeSourceUrl, validStoryGuide, type StoryGuide } from "@/lib/story-guide";

const fieldClass = "mt-1 w-full rounded-lg border border-gray-300 bg-white p-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100";
export function StoryGuideFields({ value, onChange, disabled }: { value: StoryGuide; onChange: (value: StoryGuide) => void; disabled?: boolean }) {
  return <fieldset disabled={disabled} className="space-y-3 text-sm">
    <p className="text-xs text-gray-500 dark:text-gray-400">将原作依据与自己的改写分开。资料会随每轮发送；模型不会自动联网查证，链接需附上你核对过的摘记。</p>
    <label className="block">作品与版本<input className={fieldClass} aria-label="作品与版本" maxLength={guideLimits.work} value={value.work} placeholder="例如：作品名、电影／小说版本" onChange={(e) => onChange({ ...value, work: e.target.value })} /></label>
    <label className="block">开局时间点<textarea className={fieldClass} rows={2} aria-label="开局时间点" maxLength={guideLimits.timePoint} value={value.timePoint} placeholder="处于哪一阶段？哪些后续事件尚未发生？" onChange={(e) => onChange({ ...value, timePoint: e.target.value })} /></label>
    <label className="block">原作依据<textarea className={fieldClass} rows={3} aria-label="原作依据" maxLength={guideLimits.canon} value={value.canon} placeholder="身份、事件先后、能力获得条件；不确定的地方注明待核对。" onChange={(e) => onChange({ ...value, canon: e.target.value })} /></label>
    <label className="block">本分支前提与改动<textarea className={fieldClass} rows={3} aria-label="本分支前提与改动" maxLength={guideLimits.branch} value={value.branch} placeholder="明确尚未发生／没有获得的条件、你改写的相遇方式等。后续明确更正和已确认事件可以更新前提。" onChange={(e) => onChange({ ...value, branch: e.target.value })} /></label>
    <p className="text-xs text-gray-500">这些是背景与开局依据，不会回滚已经发生的变化。人物形态、体型、衣着和持有物品可填在角色的开局状态中；进行中的剧情请用“修改设定”更正当前事实或状态。</p>
    {value.sources.map((source, index) => <div key={index} className="space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
      <div className="flex items-center justify-between"><span>来源 {index + 1} · 手动摘记</span><button type="button" className="text-red-600 dark:text-red-400" aria-label={`移除来源 ${index + 1}`} onClick={() => onChange({ ...value, sources: value.sources.filter((_, i) => i !== index) })}>移除</button></div>
      {([['title', '来源标题', 200], ['url', '来源链接', 2000], ['notes', '已核对的摘记', guideLimits.sourceNotes]] as const).map(([key, label, max]) => <label key={key} className="block">{label}<textarea className={fieldClass} rows={key === 'notes' ? 3 : 1} aria-label={label} maxLength={max} value={source[key]} onChange={(e) => onChange({ ...value, sources: value.sources.map((item, i) => i === index ? { ...item, [key]: e.target.value } : item) })} /></label>)}
      {safeSourceUrl(source.url) && <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400">打开来源自行核对</a>}
    </div>)}
    <button type="button" disabled={value.sources.length >= guideLimits.sources} className="text-blue-600 disabled:opacity-40 dark:text-blue-400" onClick={() => onChange({ ...value, sources: [...value.sources, { title: '', url: '', notes: '' }] })}>添加资料来源（{value.sources.length}/{guideLimits.sources}）</button>
  </fieldset>;
}

export default function StoryGuideEditor({ value, onSave, disabled }: { value: StoryGuide; onSave: (value: StoryGuide) => Promise<void>; disabled?: boolean }) {
  const [draft, setDraft] = useState(value);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    if (!validStoryGuide(draft)) { setError("请补齐来源标题、HTTP(S) 链接和摘记；不需要的来源可移除。"); return; }
    setSaving(true); setError("");
    try { await onSave(draft); setOpen(false); }
    catch (err) { setError("资料保存失败：" + (err instanceof Error ? err.message : "请重试")); }
    finally { setSaving(false); }
  }
  return <div className="shrink-0 px-4 py-2 text-xs border-t border-gray-200 dark:border-gray-800">
    <button type="button" aria-expanded={open} disabled={disabled || saving} onClick={() => { setDraft(value); setError(""); setOpen(!open); }} className="text-blue-600 dark:text-blue-400">原作与本分支 · {hasStoryGuide(value) ? '已配置' : '未配置'}{open ? '（收起）' : ''}</button>
    {open && <div className="mt-2 rounded-lg bg-gray-50 p-3 dark:bg-gray-900">
      <p className="mb-3 text-gray-500">仅保存到当前剧情线。世界观中的同名资料作为初始值；修改这里不会影响其他会话。保存后从下一轮生效，重新生成沿用原轮资料。清空也只影响后续请求；历史资料副本随对话保留，删除对话时一并清理。</p>
      <StoryGuideFields value={draft} onChange={setDraft} disabled={disabled || saving} />
      {error && <p role="alert" className="mt-2 text-red-600 dark:text-red-400">{error}</p>}
      <div className="mt-3 flex gap-3">
        <button type="button" disabled={disabled || saving} onClick={save} className="rounded bg-blue-600 px-3 py-2 text-white">{saving ? '保存中…' : '保存本分支资料'}</button>
        <button type="button" disabled={disabled || saving} onClick={() => setOpen(false)}>取消</button>
        <button type="button" disabled={disabled || saving} onClick={() => setDraft({ ...emptyStoryGuide, sources: [] })}>清空草稿</button>
      </div>
    </div>}
  </div>;
}

"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import { Archive, RefreshCw } from 'lucide-react';
import { accountRequest, flushWrites } from '@/lib/data-store';
import { backupLabels, type LocalBackup, type LocalBackupList, type RestorePreview } from '@/lib/local-backup-types';
const button = 'rounded-lg border border-gray-200 px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:hover:bg-gray-800';
const kinds = {automatic:'自动备份',manual:'手动备份','before-restore':'恢复前副本'};
const size = (bytes: number) => bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(2) + " MB" : Math.ceil(bytes / 1024) + " KB";
const time = (value:string) => new Date(value).toLocaleString('zh-CN');
export default function LocalBackups() {
  const [data,setData] = useState<LocalBackupList|null>(null), [error,setError] = useState(''), [notice,setNotice] = useState('');
  const [busy,setBusy] = useState(false), [all,setAll] = useState(false), [preview,setPreview] = useState<RestorePreview|null>(null), [confirmed,setConfirmed] = useState(false);
  const [removing, setRemoving] = useState<LocalBackup | null>(null);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (removing) deleteDialog.current?.showModal();
    else deleteDialog.current?.close();
  }, [removing]);
  const dialog = useRef<HTMLDialogElement>(null), generation = useRef(0), lock = useRef(false);
  const invalidatePending = useCallback(() => {generation.current++;},[]);
  const reload = useCallback(async () => {
    const ticket = ++generation.current;
    try { const result = await accountRequest('/api/backups'); if (ticket === generation.current) {setData(result);setError('');} }
    catch(error) { if (ticket === generation.current) setError(error instanceof Error ? error.message : '读取备份失败'); }
  },[]);
  useEffect(() => { void reload(); if(sessionStorage.getItem('backup-restored')) {setNotice('恢复完成。当前资料已切换，恢复前副本已保留。');sessionStorage.removeItem('backup-restored');}
    window.addEventListener('focus',reload); const timer = window.setInterval(() => { if(document.visibilityState === 'visible') void reload(); },60_000);
    return () => {invalidatePending();window.removeEventListener('focus',reload);window.clearInterval(timer);};
  },[reload,invalidatePending]);
  useEffect(() => { if(preview) {dialog.current?.showModal();setConfirmed(false);} else dialog.current?.close(); },[preview]);
  async function run(action:'create'|'preview'|'restore'|'delete', id?:string) {
    if (lock.current || (action === "delete" && (!removing || removing.id !== id))) return;
    lock.current=true;setBusy(true);setError('');setNotice('');
    try {
      await flushWrites();
      const result = await accountRequest('/api/backups',{method:'POST',body:JSON.stringify({action,id,confirmed:action === "delete",revision:preview?.revision})});
      if(action === 'preview') setPreview(result);
      else if(action === 'restore') {sessionStorage.setItem('backup-restored','1');localStorage.setItem('character-chat-restored',String(Date.now()));window.location.reload();}
      else {
        await reload();
        setNotice(action === "delete" ? "已删除所选备份。" : "备份已保存。");
      }
    } catch(error) { if(action === 'restore') setPreview(null);setError(error instanceof Error ? error.message : '操作未完成，请重试'); }
    finally {
      if (action === "delete") setRemoving(null);
      lock.current=false;
      setBusy(false);
    }
  }
  return <section aria-label="本地备份" className="mt-8 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="flex items-center gap-2 font-semibold"><Archive size={18} className="text-blue-600 dark:text-blue-400" />本地备份</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-gray-500 dark:text-gray-400">使用期间，有变更时每 15 分钟自动备份，写入前也会检查。自动备份保留最近 30 份，手动备份和恢复前副本可自行清理。</p></div><div className="flex gap-2"><button type="button" disabled={busy} onClick={() => void reload()} aria-label="刷新备份" className={button}><RefreshCw size={16} /></button><button type="button" disabled={busy} onClick={() => void run('create')} className={button}>{busy ? '正在处理…' : '立即备份'}</button></div></div>
    <p className="mt-2 text-xs leading-6 text-gray-400">仅保存当前账号，包含对话、状态、记忆、个人设置及 API 配置；文件在本机加密保存，删除资料不会同步删除旧备份。换电脑或防止硬盘损坏，仍需另外复制整个数据目录及密钥。</p>
    {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
    {data?.error && <p role="alert" className="mt-3 text-sm text-amber-700 dark:text-amber-400">{data.error}</p>}
    {notice && <p role="status" className="mt-3 text-sm text-green-700 dark:text-green-400">{notice}</p>}
    {data && <p className="mt-3 text-sm font-medium">{data.backups.length} 份备份 · 共 {size(data.backups.reduce((sum, item) => sum + item.bytes, 0))}</p>}
    <dialog ref={deleteDialog} aria-labelledby="delete-backup-title"
      onCancel={event => { event.preventDefault(); if (!busy) setRemoving(null); }}
      className="w-[min(92vw,28rem)] rounded-xl bg-white p-5 text-sm text-gray-900 backdrop:bg-black/50 dark:bg-gray-900 dark:text-gray-100">
      {removing && <>
        <h2 id="delete-backup-title" className="font-semibold">永久删除这份备份？</h2>
        <p className="my-3">{time(removing.createdAt)} · {kinds[removing.kind]} · {size(removing.bytes)}</p>
        <p>删除后将无法恢复到这个备份。当前创作资料和其他备份仍会保留。</p>
        <div className="mt-4 flex justify-end gap-3">
          <button type="button" autoFocus disabled={busy} onClick={() => setRemoving(null)}>取消</button>
          <button type="button" disabled={busy} className="rounded-lg bg-red-600 px-3 py-2 text-white"
            onClick={() => void run("delete", removing.id)}>确认删除备份</button>
        </div>
      </>}
    </dialog>
    {!data ? <p className="mt-4 text-sm text-gray-500">{error ? '备份列表暂不可用，请刷新重试。' : '正在读取备份…'}</p> : !data.backups.length ? <p className="mt-4 text-sm text-gray-500">还没有备份。已有资料会在使用时自动保存，也可以点击「立即备份」。</p> : <ul className="mt-4 divide-y divide-gray-100 dark:divide-gray-800">{(all ? data.backups : data.backups.slice(0,5)).map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="text-sm"><span className="mr-2 rounded bg-gray-100 px-2 py-1 text-xs dark:bg-gray-800">{kinds[item.kind]}</span><time>{time(item.createdAt)}</time></p><p className="mt-2 text-xs text-gray-500">{item.counts.worlds} 个世界观 · {item.counts.conversations + item.counts.groupConversations} 个对话 · {item.counts.messages + item.counts.groupMessages} 条消息 · {size(item.bytes)}</p></div><div className="flex gap-2"><button type="button" disabled={busy} onClick={() => void run('preview',item.id)} className={button}>预览恢复</button>
      <button type="button" disabled={busy} onClick={() => setRemoving(item)} className="px-2 text-sm text-red-600 dark:text-red-400">删除备份</button>
    </div></li>)}</ul>}
    {data && data.backups.length > 5 && <button type="button" onClick={() => setAll(!all)} className="mt-3 text-sm text-blue-600 dark:text-blue-400">{all ? '收起备份列表' : `查看全部 ${data.backups.length} 份备份`}</button>}
    <dialog ref={dialog} aria-labelledby="restore-title" onCancel={event => {event.preventDefault();if(!busy)setPreview(null);}} className="m-auto max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 text-gray-900 shadow-xl backdrop:bg-black/60 dark:bg-gray-900 dark:text-gray-100 sm:p-6">
      {preview && <><h2 id="restore-title" className="text-lg font-semibold">恢复备份预览</h2><p className="mt-2 text-sm leading-6 text-gray-500 dark:text-gray-400">恢复到 {time(preview.backup.createdAt)} 的{ kinds[preview.backup.kind] }。确认后会替换当前账号的全部资料与设置，账号密码保持不变。系统会先保存恢复前副本。</p><div className="mt-4 overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr className="border-b dark:border-gray-700"><th className="py-2">资料</th><th>当前 → 恢复后</th><th>新增</th><th>移除</th><th>改动</th></tr></thead><tbody>{preview.changes.filter(row => row.current || row.saved).map(row => <tr key={row.collection} className="border-b border-gray-100 dark:border-gray-800"><th className="py-2 font-normal">{backupLabels[row.collection]}</th><td>{row.current} → {row.saved}</td><td>{row.added}</td><td>{row.removed}</td><td>{row.updated}</td></tr>)}</tbody></table></div><label className="mt-5 flex items-start gap-2 text-sm leading-6"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={busy} className="mt-1.5" />我确认替换当前账号资料及 API 配置；其他打开的页面将重新加载。</label><div className="mt-5 flex justify-end gap-3"><button type="button" disabled={busy} onClick={() => setPreview(null)} className={button}>取消</button><button type="button" disabled={busy || !confirmed} onClick={() => void run('restore',preview.backup.id)} className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700 disabled:opacity-50">{busy ? '正在恢复…' : '确认恢复'}</button></div></>}
    </dialog>
  </section>;
}

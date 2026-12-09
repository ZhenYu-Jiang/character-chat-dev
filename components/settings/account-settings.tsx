"use client";
import { useState } from 'react';
import { useAccount } from '@/components/account-provider';
import { accountRequest } from '@/lib/data-store';
export default function AccountSettings() {
  const account=useAccount();
  const [current,setCurrent]=useState(''),[next,setNext]=useState(''),[confirm,setConfirm]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  return <section className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-900">
    <h2 className="mb-2 text-lg font-semibold text-gray-900 dark:text-gray-100">账号</h2>
    <p className="mb-4 text-sm text-gray-500">当前账号：{account?.username}。资料和 API 配置仅属于此账号。</p>
    <details><summary className="cursor-pointer text-sm text-blue-600 dark:text-blue-400">修改密码</summary>
      <form className="mt-4 space-y-3" onSubmit={async event=>{
        event.preventDefault();if(busy)return;setError('');setMessage('');
        if(next!==confirm){setError('两次新密码不一致');return;}setBusy(true);
        try {await accountRequest('/api/auth',{method:'POST',body:JSON.stringify({action:'password',currentPassword:current,nextPassword:next})});setCurrent('');setNext('');setConfirm('');setMessage('密码已修改，其他登录会话已失效。');}
        catch(error){setError(error instanceof Error?error.message:'密码修改失败');}finally{setBusy(false);}
      }}>
        <label className="block text-sm">当前密码<input disabled={busy} required type="password" maxLength={128} autoComplete="current-password" value={current} onChange={event=>setCurrent(event.target.value)} className="mt-1 w-full rounded-lg border p-2 dark:border-gray-600 dark:bg-gray-800" /></label>
        <label className="block text-sm">新密码<input disabled={busy} required type="password" minLength={8} maxLength={128} aria-describedby="account-password-hint" autoComplete="new-password" value={next} onChange={event=>setNext(event.target.value)} className="mt-1 w-full rounded-lg border p-2 dark:border-gray-600 dark:bg-gray-800" /></label><p id="account-password-hint" className="text-xs text-gray-500">8–128 位</p>
        <label className="block text-sm">确认新密码<input disabled={busy} required type="password" minLength={8} maxLength={128} autoComplete="new-password" value={confirm} onChange={event=>setConfirm(event.target.value)} className="mt-1 w-full rounded-lg border p-2 dark:border-gray-600 dark:bg-gray-800" /></label>
        {error&&<p role="alert" className="text-sm text-red-600">{error}</p>}{message&&<p role="status" className="text-sm text-green-600">{message}</p>}
        <button disabled={busy} className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white disabled:opacity-50">{busy?'正在保存…':'保存新密码'}</button>
      </form>
    </details>
  </section>;
}

"use client";
import { createContext, useContext, useEffect, useState } from 'react';
import AuthScreen from "@/components/auth/auth-screen";
import { accountRequest, bindAccount, flushWrites } from '@/lib/data-store';
type Account = { id:string; username:string };
const AccountContext = createContext<Account | null>(null);
export const useAccount = () => useContext(AccountContext);
export default function AccountProvider({children}:{children:React.ReactNode}) {
  const [user,setUser] = useState<Account|null>(null), [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  useEffect(() => {
    accountRequest('/api/auth').then(result => { bindAccount(result.user?.id || '', result.user?.epoch || 0); setUser(result.user); }).catch(e => setError(e.message)).finally(() => setLoading(false));
    const expire = () => { bindAccount(''); window.location.replace('/'); };
    const restored = () => { window.location.reload(); };
    const switched = (event:StorageEvent) => { if (event.key === 'character-chat-account') expire(); if (event.key === 'character-chat-restored') restored(); };
    window.addEventListener('account-data-restored',restored);
    window.addEventListener('account-expired',expire); window.addEventListener('storage',switched);
    return () => { window.removeEventListener('account-data-restored',restored); window.removeEventListener('account-expired',expire); window.removeEventListener('storage',switched); };
  },[]);
  useEffect(() => {
    if (!user) return;
    const check = () => { if (document.visibilityState === 'visible') void accountRequest('/api/backups', {method:'POST',body:JSON.stringify({action:'check'})}).catch(() => undefined); };
    const timer = window.setInterval(check,60_000);
    const initial = window.setTimeout(check,5_000);
    window.addEventListener('focus',check);
    return () => { window.clearInterval(timer); window.clearTimeout(initial); window.removeEventListener('focus',check); };
  },[user]);
  if (loading) return <div className="grid h-dvh place-items-center">正在连接本地服务…</div>;
  if (user) return <AccountContext.Provider value={user}>{children}</AccountContext.Provider>;
  return <AuthScreen initialError={error} />;
}
export function AccountButton() {
  const user = useAccount();
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const logout = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await flushWrites();
      if (!window.dispatchEvent(new Event('before-account-logout', { cancelable: true }))) throw new Error('还有未保存的输入，请先重试保存草稿后退出');
      await accountRequest('/api/auth', { method: 'POST', body: JSON.stringify({ action: 'logout' }) });
      localStorage.setItem('character-chat-account', String(Date.now())); window.location.replace('/');
    } catch (error) { setError(error instanceof Error ? error.message : '退出失败'); setBusy(false); }
  };
  return <div className="border-t border-gray-200 p-3 text-sm dark:border-gray-800">
    <div className="flex items-center justify-between gap-2"><span className="truncate" title={user?.username}>账号：{user?.username}</span>
      <button disabled={busy} className="shrink-0 text-blue-600 disabled:opacity-50" onClick={logout}>{busy ? '正在退出…' : '退出登录'}</button>
    </div>{error && <p role="alert">{error}</p>}
  </div>;
}

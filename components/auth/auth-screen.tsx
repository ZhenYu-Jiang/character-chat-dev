"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Eye, EyeOff, LoaderCircle, LockKeyhole, Moon, Sun, UserRound } from "lucide-react";
import { usePathname } from "next/navigation";
import { accountRequest } from "@/lib/data-store";

export default function AuthScreen({ initialError = "" }: { initialError?: string }) {
  const path = usePathname();
  const [register, setRegister] = useState(false);
  const [username, setUsername] = useState(""), [password, setPassword] = useState(""), [confirm, setConfirm] = useState("");
  const [visible, setVisible] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(initialError);
  const [dark, setDark] = useState(false);
  const submitting = useRef(false), chosenTheme = useRef(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    let preference: string | null = null;
    try { preference = localStorage.getItem("character-chat-login-theme"); } catch { /* System theme remains available without browser storage. */ }
    chosenTheme.current = preference === "dark" || preference === "light";
    setDark(chosenTheme.current ? preference === "dark" : media.matches);
    const change = () => { if (!chosenTheme.current) setDark(media.matches); };
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  function toggleTheme() {
    chosenTheme.current = true; setDark(!dark);
    try { localStorage.setItem("character-chat-login-theme", dark ? "light" : "dark"); } catch { /* The toggle still works for this visit. */ }
  }
  const inputClass = "w-full rounded-lg border border-gray-300 bg-white py-3 pl-11 pr-4 text-base text-gray-900 outline-none transition-colors placeholder:text-gray-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:focus:border-blue-500";
  return <div className={dark ? "dark" : ""} style={{ colorScheme: dark ? "dark" : "light" }}>
    <div className="h-dvh overflow-y-auto bg-gray-50 text-gray-900 dark:bg-gray-950 dark:text-gray-100">
      <div className="flex min-h-full flex-col">
        <header className="shrink-0 border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
            <div className="flex items-center gap-4">
              <span className="text-lg font-bold">CharacterChat Dev</span>
              <span className="hidden border-l border-gray-200 pl-4 text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400 sm:block">角色对话与小说创作</span>
            </div>
            <button type="button" onClick={toggleTheme} aria-label={dark ? "切换为浅色" : "切换为深色"} title={dark ? "切换为浅色" : "切换为深色"} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-gray-500 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-gray-400 dark:hover:bg-gray-800">
              {dark ? <Sun size={20} /> : <Moon size={20} />}
            </button>
          </div>
        </header>
        <main className="flex flex-1 items-center justify-center px-4 py-8 sm:py-12">
          <section className="w-full max-w-[420px] rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900 sm:p-8" aria-labelledby="auth-title">
            <h1 id="auth-title" className="text-2xl font-semibold">{register ? "创建本机账号" : "登录账号"}</h1>
            <p className="mt-2 text-sm leading-6 text-gray-500 dark:text-gray-400">{register ? "创建账号，独立保存你的资料与 API 配置。" : path === "/data" ? "登录后，整理和备份你的创作资料。" : "继续你的角色对话与故事创作。"}</p>
            <form className="mt-6 space-y-5" aria-busy={busy} onSubmit={async event => {
              event.preventDefault(); if (submitting.current) return; setError("");
              if (register && password !== confirm) { setError("两次密码不一致"); return; }
              submitting.current = true; setBusy(true);
              try {
                await accountRequest("/api/auth", { method: "POST", body: JSON.stringify({ action: register ? "register" : "login", username, password }) });
                try { localStorage.setItem("character-chat-account", String(Date.now())); } catch { /* The session cookie still signs in this page. */ }
                window.location.reload();
              } catch (error) { setError(error instanceof Error ? error.message : "登录失败"); submitting.current = false; setBusy(false); }
            }}>
              <div><label htmlFor="login-username" className="mb-2 block text-sm font-medium">账号</label><div className="relative"><UserRound size={17} aria-hidden="true" className="pointer-events-none absolute left-4 top-4 text-gray-400" /><input id="login-username" name="username" disabled={busy} required pattern="[A-Za-z0-9_-]{3,32}" maxLength={32} autoComplete="username" autoCapitalize="none" spellCheck={false} aria-describedby={register ? "username-hint" : undefined} placeholder="输入你的账号" value={username} onChange={event => setUsername(event.target.value)} className={inputClass} /></div>{register && <p id="username-hint" className="mt-2 text-xs leading-5 text-gray-500 dark:text-gray-400">3–32 位字母、数字、下划线或短横线</p>}</div>
              <div><label htmlFor="login-password" className="mb-2 block text-sm font-medium">密码</label><div className="relative"><LockKeyhole size={17} aria-hidden="true" className="pointer-events-none absolute left-4 top-4 text-gray-400" /><input id="login-password" name="password" disabled={busy} required type={visible ? "text" : "password"} autoComplete={register ? "new-password" : "current-password"} minLength={8} maxLength={128} placeholder={register ? "设置密码，至少 8 位" : "输入密码"} value={password} onChange={event => setPassword(event.target.value)} className={inputClass + " pr-12"} /><button disabled={busy} type="button" aria-label={visible ? "隐藏密码" : "显示密码"} aria-pressed={visible} onClick={() => setVisible(!visible)} className="absolute right-2 top-2 rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-gray-800 dark:hover:text-gray-200">{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></div>
              {register && <div><label htmlFor="login-confirm" className="mb-2 block text-sm font-medium">确认密码</label><div className="relative"><LockKeyhole size={17} aria-hidden="true" className="pointer-events-none absolute left-4 top-4 text-gray-400" /><input id="login-confirm" disabled={busy} required type={visible ? "text" : "password"} autoComplete="new-password" minLength={8} maxLength={128} placeholder="再次输入密码" value={confirm} onChange={event => setConfirm(event.target.value)} className={inputClass} /></div></div>}
              {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm leading-6 text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}
              <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:opacity-60 dark:focus-visible:ring-offset-gray-900">{busy ? <><LoaderCircle size={17} className="animate-spin" />正在处理…</> : <>{register ? "创建并登录" : "登录"}<ArrowRight size={17} aria-hidden="true" /></>}</button>
              <button disabled={busy} type="button" className="min-h-11 w-full rounded-lg text-center text-sm text-blue-600 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60 dark:text-blue-400 dark:hover:bg-blue-900/20" onClick={() => { setRegister(!register); setPassword(""); setConfirm(""); setVisible(false); setError(""); }}>{register ? "已有账号，返回登录" : "没有账号？创建本机账号"}</button>
            </form>
          </section>
        </main>
        <footer className="shrink-0 px-5 pb-6 text-center text-xs leading-6 text-gray-500 dark:text-gray-400">
          <p className="flex items-center justify-center gap-1.5"><LockKeyhole size={13} aria-hidden="true" />每个账号的资料与 API 配置独立保存</p>
          <p>登录后可在「数据管理」中整理与备份</p>
        </footer>
      </div>
    </div>
  </div>;
}

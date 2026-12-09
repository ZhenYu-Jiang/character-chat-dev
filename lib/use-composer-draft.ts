"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { db, saveComposerDraft } from "./data-store";
import type { ComposerDraft } from "./types";

const empty = (): ComposerDraft => ({ text: "", ending: "" });
/** Draft belongs to its parent, so deletion and exports include it automatically. */
export function useComposerDraft(table: "novels" | "roles" | "conversations" | "groupConversations", id: string) {
  const key = table + ":" + id;
  const cursor = useRef({ value: empty() });
  const current = useRef({ key, draft: empty(), ready: false });
  const [view, setView] = useState(current.current);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<"loading" | "saved" | "saving" | "error">("loading");
  const revision = useRef(0), saved = useRef(0), generation = useRef(0);
  const [reload, setReload] = useState(0);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    const pending = () => current.current.ready && saved.current < revision.current;
    const leave = (event: BeforeUnloadEvent) => { if (pending()) { event.preventDefault(); event.returnValue = ""; } };
    const logout = (event: Event) => { if (pending()) event.preventDefault(); };
    window.addEventListener("beforeunload", leave); window.addEventListener("before-account-logout", logout);
    return () => { window.removeEventListener("beforeunload", leave); window.removeEventListener("before-account-logout", logout); };
  }, []);
  useEffect(() => {
    let active = true;
    generation.current++;
    current.current = { key, draft: empty(), ready: false };
    setView(current.current);
    setError(""); setStatus("loading"); revision.current = 0; saved.current = 0;
    db.table(table).get(id).then(row => {
      if (!active) return;
      current.current = { key, draft: { ...empty(), ...row?.composerDraft }, ready: !!row };
      cursor.current = { value: current.current.draft };
      setView(current.current); setStatus(row ? "saved" : "error");
      if (!row) setError("会话不存在或已被删除，请返回列表检查");
    }).catch(() => { if (active) { setError("草稿读取失败，请重试读取后再输入"); setStatus("error"); } });
    return () => { active = false; };
  }, [table, id, key, reload]);

  const save = useCallback((draft: ComposerDraft) => {
    const version = ++revision.current, requestGeneration = generation.current;
    setStatus("saving"); setError("");
    void saveComposerDraft(table, id, draft, cursor.current).then(count => {
      if (!mounted.current || current.current.key !== key || generation.current !== requestGeneration) return;
      if (count) saved.current = Math.max(saved.current, version);
      if (version !== revision.current) return;
      setStatus(count ? "saved" : "error"); setError(count ? "" : "会话已删除，请先复制输入内容");
    }).catch((error) => {
      if (mounted.current && current.current.key === key && generation.current === requestGeneration && version === revision.current) {
        setStatus("error"); setError(error instanceof Error ? error.message : "草稿保存失败，输入仍在页面中。可重试保存，或先复制内容。");
      }
    });
  }, [key, table, id]);
  const update = useCallback((patch: Partial<ComposerDraft>) => {
    const state = current.current;
    if (state.key !== key || !state.ready) return;
    const draft = { ...state.draft, ...patch };
    current.current = { key, draft, ready: true }; setView(current.current); save(draft);
  }, [key, save]);
  const retry = useCallback(() => {
    if (current.current.key !== key) return;
    if (current.current.ready) save(current.current.draft); else setReload(value => value + 1);
  }, [key, save]);

  const clearSent = useCallback((text: string, ending?: string) => {
    const state = current.current;
    if (state.key !== key) return;
    update({ ...(state.draft.text.trim() === text.trim() ? { text: "" } : {}),
      ...(ending !== undefined && state.draft.ending === ending ? { ending: "" } : {}) });
  }, [key, update]);
  // Confirmation already cleared the draft in the chapter transaction.
  const acceptSaved = (draft: ComposerDraft) => {
    if (current.current.key !== key) return;
    cursor.current = { value: draft };
    current.current = { key, draft, ready: true };
    saved.current = ++revision.current;
    setView(current.current);
    setError("");
    setStatus("saved");
  };
  return { acceptSaved, draft: view.key === key ? view.draft : empty(), ready: view.key === key && view.ready, update, clearSent, error, status, retry };
}

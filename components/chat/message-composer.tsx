"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Maximize2, Minimize2, Send, Square } from "lucide-react";

interface Props {
  value: string;
  draftStatus?: ReactNode;
  onChange: (value: string) => void;
  onSend: () => void;
  disabled?: boolean;
  busy?: boolean;
  onStop?: () => void;
  placeholder?: string;
  label: string;
  sendLabel: string;
}

/** One controlled draft is shared by the compact input and the expanded editor. */
export default function MessageComposer({ draftStatus, value, onChange, onSend, disabled, busy, onStop, placeholder, label, sendLabel }: Props) {
  const [expanded, setExpanded] = useState(false);
  const inlineRef = useRef<HTMLTextAreaElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const selection = useRef({ start: 0, end: 0, scrollTop: 0 });
  const canSend = !disabled && !busy && !!value.trim();

  const resize = useCallback(() => {
    const field = inlineRef.current;
    if (!field) return;
    const viewport = window.visualViewport?.height ?? window.innerHeight;
    const limit = Math.max(68, Math.min(200, viewport * 0.24));
    field.style.height = "0px";
    field.style.height = Math.max(68, Math.min(field.scrollHeight + 2, limit)) + "px";
  }, []);
  useLayoutEffect(resize, [value, resize]);
  useEffect(() => {
    const field = inlineRef.current;
    if (!field) return;
    let width = field.clientWidth;
    const observer = new ResizeObserver(() => {
      if (field.clientWidth !== width) { width = field.clientWidth; resize(); }
    });
    observer.observe(field);
    window.addEventListener("resize", resize);
    window.visualViewport?.addEventListener("resize", resize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resize);
      window.visualViewport?.removeEventListener("resize", resize);
    };
  }, [resize]);

  useLayoutEffect(() => {
    if (!expanded) return;
    dialogRef.current?.showModal();
    const editor = editorRef.current;
    if (editor) {
      editor.focus();
      editor.setSelectionRange(selection.current.start, selection.current.end);
      editor.scrollTop = selection.current.scrollTop;
    }
  }, [expanded]);

  function remember(field: HTMLTextAreaElement | null) {
    if (field) selection.current = { start: field.selectionStart, end: field.selectionEnd, scrollTop: field.scrollTop };
  }
  function closeEditor() {
    remember(editorRef.current);
    setExpanded(false);
    requestAnimationFrame(() => {
      const field = inlineRef.current;
      if (field) {
        field.focus();
        field.setSelectionRange(selection.current.start, selection.current.end);
        field.scrollTop = selection.current.scrollTop;
      }
    });
  }
  function submit() {
    if (!canSend) return;
    onSend();
    setExpanded(false);
  }
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>, large = false) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter" && (large ? event.ctrlKey || event.metaKey : !event.shiftKey)) {
      event.preventDefault();
      submit();
    }
  }
  const fieldStyle = "min-w-0 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none resize-none text-base sm:text-sm leading-6 disabled:opacity-60";

  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-400">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3"><span>{value.length} 字<span className="hidden sm:inline"> · Enter 发送，Shift+Enter 换行</span></span>{!expanded && draftStatus}</div>
        <button type="button" disabled={disabled} onClick={() => { remember(inlineRef.current); setExpanded(true); }}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-gray-800 disabled:opacity-40">
          <Maximize2 size={14} />展开编辑
        </button>
      </div>
      <div className="flex items-end gap-2">
        <textarea ref={inlineRef} aria-label={label} value={value} onChange={event => onChange(event.target.value)}
          onKeyDown={event => keyDown(event)} disabled={disabled} placeholder={placeholder} rows={2}
          className={"flex-1 min-h-[68px] overflow-y-auto rounded-xl px-4 py-2.5 " + fieldStyle} />
        {(disabled || busy) && onStop ? (
          <button type="button" onClick={onStop} aria-label="停止生成" className="shrink-0 rounded-xl bg-red-600 p-2.5 text-white"><Square size={18} /></button>
        ) : (
          <button type="button" aria-label={sendLabel} onClick={submit} disabled={!canSend}
            className="shrink-0 rounded-xl bg-blue-600 p-2.5 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"><Send size={18} /></button>
        )}
      </div>
      {expanded && (
        <dialog ref={dialogRef} aria-label="展开编辑消息" onCancel={event => { event.preventDefault(); closeEditor(); }}
          className="h-[85dvh] max-h-[calc(100dvh_-_1rem)] w-[calc(100%_-_1rem)] max-w-5xl overflow-hidden rounded-2xl bg-white p-0 text-gray-900 shadow-xl backdrop:bg-black/50 dark:bg-gray-900 dark:text-gray-100">
          <div className="flex h-full min-h-0 flex-col p-4 sm:p-6">
            <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
              <h2 className="font-semibold">编辑长文本</h2>
              <button type="button" onClick={closeEditor} className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm hover:bg-gray-100 dark:hover:bg-gray-800">
                <Minimize2 size={16} />收起编辑
              </button>
            </div>
            <textarea ref={editorRef} aria-label="长文本内容" value={value} onChange={event => onChange(event.target.value)}
              onKeyDown={event => keyDown(event, true)} disabled={disabled} placeholder={placeholder}
              className={"flex-1 min-h-0 w-full overflow-y-auto rounded-xl p-4 " + fieldStyle} />
            <div className="mt-3 flex shrink-0 items-center justify-between gap-3">
              <div className="text-xs leading-5 text-gray-500 dark:text-gray-400">
                {draftStatus}<div>{value.length} 字 · 收起后保留草稿</div>
                <div>Enter 换行<span className="hidden sm:inline">，Ctrl / ⌘ + Enter 发送</span></div>
              </div>
              <button type="button" disabled={!canSend} onClick={submit}
                className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm text-white hover:bg-blue-700 disabled:opacity-50"><Send size={16} />发送消息</button>
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
}

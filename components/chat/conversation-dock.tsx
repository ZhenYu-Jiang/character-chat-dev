"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { BookOpen, PencilLine, Settings2, X } from 'lucide-react';

interface Props {
  children: ReactNode;
  modes?: ReactNode;
  actions?: ReactNode | ((reading: boolean) => ReactNode);
  feedback?: ReactNode;
  summary?: string;
  settingsTitle?: string;
  settings: (close: () => void) => ReactNode;
}

/** Keep one mounted composer: reading and settings never discard its draft. */
export default function ConversationDock({ children, modes, actions, feedback, summary, settingsTitle = '剧情设置', settings }: Props) {
  const [reading, setReading] = useState(false);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const editorId = useId();
  useEffect(() => { if (open) dialog.current?.showModal(); else dialog.current?.close(); }, [open]);
  const close = () => setOpen(false);
  const control = 'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800';
  return <section aria-label="对话操作区" className="shrink-0 border-t border-gray-200 bg-white px-3 py-2 dark:border-gray-800 dark:bg-gray-950 sm:px-4">
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-center gap-2">
        {!reading && modes}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {typeof actions === 'function' ? actions(reading) : actions}
          <button type="button" aria-expanded={!reading} aria-controls={editorId} onClick={() => setReading(!reading)} className={control}>
            {reading ? <PencilLine size={15} /> : <BookOpen size={15} />}{reading ? '返回编辑' : '专注阅读'}
          </button>
          {!reading && <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={control}><Settings2 size={15} />{settingsTitle}</button>}
        </div>
      </div>
      {feedback && <div className="max-h-24 overflow-y-auto text-xs">{feedback}</div>}
      <div id={editorId} hidden={reading} className="mt-1.5">
        {summary && <button type="button" title={summary} onClick={() => setOpen(true)} className="mb-1 block max-w-full truncate text-left text-[11px] text-gray-500 dark:text-gray-400">{summary}</button>}
        {children}
      </div>
    </div>
    <dialog ref={dialog} aria-labelledby={titleId} onCancel={event => {event.preventDefault();close();}} className="m-auto max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-2xl overflow-y-auto rounded-2xl bg-white p-4 text-gray-900 shadow-xl backdrop:bg-black/50 dark:bg-gray-900 dark:text-gray-100 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3"><h2 id={titleId} className="text-lg font-semibold">{settingsTitle}</h2><button type="button" onClick={close} aria-label="关闭对话设置" className={control}><X size={18} /></button></div>
      <div className="space-y-4">{settings(close)}</div>
      <div className="mt-5 flex justify-end"><button type="button" onClick={close} className="rounded-lg border border-gray-200 px-4 py-2 text-sm hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800">返回对话</button></div>
    </dialog>
  </section>;
}

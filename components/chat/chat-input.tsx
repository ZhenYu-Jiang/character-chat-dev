"use client";

import { type ReactNode } from "react";
import MessageComposer from "./message-composer";

interface Props {
  value: string;
  embedded?: boolean;
  draftStatus?: ReactNode;
  onChange: (value: string) => void;
  onSend: (text: string) => void;
  disabled?: boolean;
  onStop?: () => void;
  placeholder?: string;
  beforeInput?: (text: string) => ReactNode;
}

export default function ChatInput({ embedded, draftStatus, value: text, onChange: setText, onSend, disabled, placeholder, onStop, beforeInput }: Props) {

  function submit() {
    if (!text.trim() || disabled) return;
    onSend(text.trim());
  }

  return (
    <div className={embedded ? "" : "shrink-0 border-t border-gray-200 dark:border-gray-800 p-4"}>
      {beforeInput?.(text)}
      <MessageComposer draftStatus={draftStatus} value={text} onChange={setText} onSend={submit} disabled={disabled} onStop={onStop}
        label="消息内容" sendLabel="发送消息" placeholder={placeholder || "输入消息…"} />
    </div>
  );
}

"use client";

import { useEffect, useRef, useMemo } from "react";
import type { StoryState } from "@/lib/story-state";
import type { Message, RoleMemory } from "@/lib/types";
import MessageBubble from "./message-bubble";
import StructuredMessage from "@/components/structured-message";
import StoryMessage from "@/components/story-message";
import { previousStoryStates } from "@/lib/story-diff";
import { isStoryResponse } from "@/lib/story-parser";
import { RoleAvatar } from "@/components/icons";

interface Props {
  messages: Message[];
  onFavorite?: (id: string, value: boolean) => void;
  onEdit?: (replyId: string, text: string) => void;
  onRegenerate?: (id: string) => void;
  canRegenerate?: (id: string) => boolean;
  onDelete?: (message: Message) => void;
  memories?: RoleMemory[];
  currentState?: StoryState;
  initialState?: StoryState;
  roleName?: string;
  roleAvatar?: string;
  streamingContent?: string;
  isLoading?: boolean;
}

export default function MessageList({
  messages, memories, currentState, initialState, onFavorite, onEdit, onRegenerate, canRegenerate, onDelete,
  roleName,
  roleAvatar,
  streamingContent,
  isLoading,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (followRef.current) bottomRef.current?.scrollIntoView({ behavior: "auto", block: "end" });
  }, [messages, streamingContent]);

  const notebook = useMemo(() => {
    const indices = new Map(messages.map((m, index) => [m.id, index]));
    return new Map(messages.map((message, index) => [message.id, (memories ?? []).filter((memory) => memory.sourceMessageId ? (indices.get(memory.sourceMessageId) ?? Infinity) <= index : new Date(memory.createdAt) <= new Date(message.timestamp))]));
  }, [messages, memories]);
  const previousStates = useMemo(() => initialState ? previousStoryStates(messages, initialState) : undefined, [messages, initialState]);
  const visibleMessages = messages.filter((m) => m.role !== "system");

  return (
    <div role="region" aria-label="对话正文" ref={containerRef} onScroll={() => { const el = containerRef.current; if (el) followRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100; }} className="flex-1 min-h-0 overflow-y-auto px-4 py-6 space-y-6">
      {visibleMessages.length === 0 && !streamingContent && (
        <div className="text-center text-gray-400 dark:text-gray-600 py-12">
          <div className="mb-3 flex justify-center">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-gray-300 dark:text-gray-600">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
            </svg>
          </div>
          <p>开始和角色对话吧</p>
        </div>
      )}

      {visibleMessages.map((msg, index) => (
        <MessageBubble
          key={msg.id}
          message={msg}
          previousState={previousStates?.get(msg.id)}
          onFavorite={onFavorite ? value => onFavorite(msg.id, value) : undefined}
          onEdit={onEdit && msg.role === "user" && visibleMessages[index+1]?.role === "assistant" && canRegenerate?.(visibleMessages[index+1].id)
            ? text => onEdit(visibleMessages[index+1].id, text) : undefined}
          onDelete={onDelete ? () => onDelete(msg) : undefined}
          onRegenerate={msg.role === "assistant" && canRegenerate?.(msg.id) ? () => onRegenerate?.(msg.id) : undefined}
          laterCount={messages.length - messages.indexOf(msg) - 1}
          disabled={isLoading}
          memories={notebook.get(msg.id)}
          roleName={roleName}
          roleAvatar={roleAvatar}
        />
      ))}

      {streamingContent && (
        <div className="conversation-row flex gap-3">
          <div className={`shrink-0 pt-1 ${currentState || isStoryResponse(streamingContent) ? "hidden sm:block" : ""}`}>
            <RoleAvatar color={roleAvatar || "#6b7280"} name={roleName || "AI"} size={32} />
          </div>
          <div className={currentState || isStoryResponse(streamingContent) ? "min-w-0 flex-1" : "max-w-[85%]"}>
            {roleName && (
              <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">{roleName}</div>
            )}
            <div className="inline-block px-4 py-3 rounded-2xl text-sm leading-relaxed bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-bl-md border border-gray-200 dark:border-gray-700 shadow-sm">
              {currentState || isStoryResponse(streamingContent) ? (
                <StoryMessage content={streamingContent} snapshot={currentState} pending memories={memories?.map((m) => m.content)} />
              ) : (
                <StructuredMessage content={streamingContent} />
              )}
              <span className="inline-block w-1.5 h-4 bg-gray-400 dark:bg-gray-500 animate-pulse ml-0.5 align-middle" />
            </div>
          </div>
        </div>
      )}

      {isLoading && !streamingContent && (
        <div className="conversation-row flex gap-3">
          <div className="shrink-0 pt-1">
            <RoleAvatar color={roleAvatar || "#6b7280"} name={roleName || "AI"} size={32} />
          </div>
          <div className="flex items-center gap-1 px-4 py-3 bg-white dark:bg-gray-800 rounded-2xl rounded-bl-md border border-gray-200 dark:border-gray-700 shadow-sm">
            <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
            <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
            <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}

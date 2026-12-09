"use client";

import FavoriteButton from "./favorite-button";
import ContextDetails from "./context-details";
import StateChanges from "./state-changes";
import type { StoryState } from "@/lib/story-state";
import { memo } from "react";
import MessageActions from "./message-actions";
import type { MemorySource } from "@/lib/story-memory";
import type { Message } from "@/lib/types";
import StructuredMessage from "@/components/structured-message";
import StoryMessage from "@/components/story-message";
import { isStoryResponse } from "@/lib/story-parser";
import { RoleAvatar, UserAvatarSvg } from "@/components/icons";

interface Props {
  message: Message;
  previousState?: StoryState;
  onFavorite?: (value: boolean) => void;
  onEdit?: (text: string) => void;
  onRegenerate?: () => void;
  onDelete?: () => void;
  laterCount?: number;
  disabled?: boolean;
  roleName?: string;
  roleAvatar?: string;
  memories?: Array<MemorySource | string>;
}

function MessageBubble({ message, previousState, roleName, roleAvatar, memories, onFavorite, onEdit, onRegenerate, onDelete, laterCount, disabled }: Props) {
  if (message.role === "system") return null;

  const isUser = message.role === "user";
  const storyReply = !isUser && (!!message.storyState || isStoryResponse(message.content));

  return (
    <div id={"passage-" + encodeURIComponent(message.id)} className={`conversation-row flex gap-3 ${isUser ? "flex-row-reverse" : "flex-row"}`}>
      <div className={`shrink-0 pt-1 ${storyReply ? "hidden sm:block" : ""}`}>
        {isUser ? (
          <UserAvatarSvg size={32} />
        ) : (
          <RoleAvatar color={roleAvatar || "#6b7280"} name={roleName || "AI"} size={32} />
        )}
      </div>
      <div className={`${storyReply ? "min-w-0 flex-1" : "max-w-[85%]"} ${isUser ? "text-right" : "text-left"}`}>
        {!isUser && roleName && (
          <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">{roleName}</div>
        )}
        {message.inputMode === "settings" && <div className="text-xs text-blue-500 mb-1">设定调整</div>}
        {message.inputMode === "query" && <div className="text-xs text-blue-500 mb-1">询问／假设 · 不推进剧情</div>}
        <div
          className={`inline-block px-4 py-3 rounded-2xl text-sm leading-relaxed ${
            isUser
              ? "bg-blue-500 text-white rounded-br-md"
              : "bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-bl-md border border-gray-200 dark:border-gray-700 shadow-sm"
          }`}
        >
          {isUser || (!message.storyState && !isStoryResponse(message.content)) ? (
            <StructuredMessage content={message.content} isUser={isUser} />
          ) : (
            <StoryMessage content={message.content} snapshot={message.storyState} warning={message.storySkipped ? "已跳过本轮正文，后续从上次确认的位置继续。" : message.storyWarning} memories={memories} review={message.storyReview} />
          )}
        </div>
        {onDelete && <MessageActions favorite={onFavorite && <FavoriteButton row={message} onChange={onFavorite} disabled={disabled} />} edit={onEdit ? { text: message.content, submit: onEdit } : undefined} onRegenerate={onRegenerate} onDelete={onDelete} laterCount={laterCount} disabled={disabled} />}
        <StateChanges before={previousState} after={message.storyState} unconfirmed={!!message.storyWarning} />
        {message.stateRepaired && <p className="mt-1 text-xs text-gray-500">状态单独修复 · 正文未改动</p>}
        <ContextDetails trace={message.contextTrace} />
        {isUser && message.storyEnding && <p className="mt-1 text-xs text-gray-500">结束条件：{message.storyEnding}</p>}
        <div className="text-xs text-gray-400 mt-1">
          {new Date(message.timestamp).toLocaleTimeString("zh-CN", {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </div>
      </div>
    </div>
  );
}

export default memo(MessageBubble);

import type { GroupConversation } from "@/lib/types";
import type { GroupConversationSummary } from "@/lib/group-conversations";

export default function GroupConversationProgress({ conversation, summary }: {
  conversation: GroupConversation;
  summary: GroupConversationSummary;
}) {
  return <div className="mt-2 space-y-1 text-xs text-gray-500 dark:text-gray-400">
    <p>
      {summary.messageCount === 0 ? "尚无消息" : summary.inputCount === 0 && !summary.autoInputCount
        ? `已有 ${summary.messageCount} 条内容 · 尚未发送消息`
        : `共 ${summary.messageCount} 条消息 · 你发送 ${summary.inputCount} 条`}{summary.autoInputCount ? ` · 自动续聊 ${summary.autoInputCount} 轮` : ""}
    </p>
    {summary.preview && <p className="truncate text-gray-600 dark:text-gray-300">
      {summary.lastRole === "assistant" ? "最近内容：" : "最近输入："}{summary.preview}
    </p>}
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-gray-400 dark:text-gray-500">
      <span>创建：{new Date(conversation.createdAt).toLocaleString("zh-CN")}</span>
      <span>更新：{new Date(conversation.updatedAt).toLocaleString("zh-CN")}</span>
    </div>
  </div>;
}

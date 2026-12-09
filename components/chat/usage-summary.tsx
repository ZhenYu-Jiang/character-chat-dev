"use client";
import { useEffect, useState } from "react";
import { accountRequest } from "@/lib/data-store";
import { usageScope } from "@/lib/usage-report";
import type { TokenUsage } from "@/lib/token-usage";

type Row = TokenUsage & { day: string; requests: number };
export default function UsageSummary({ account = false, conversation }: { account?: boolean; conversation?: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let version = 0;
    const refresh = () => {
      const ticket = ++version;
      const scope = account ? "" : "&scope=" + encodeURIComponent(conversation ? "chat/" + conversation : usageScope());
      accountRequest("/api/data?view=usage" + scope).then(result => {
        if (ticket === version) setRows(result);
      }).catch(() => { if (ticket === version) setError("用量暂时无法读取"); });
    };
    const failed = () => setError("部分用量未能记录");
    refresh();
    window.addEventListener("usage-changed", refresh);
    window.addEventListener("usage-error", failed);
    window.addEventListener("focus", refresh);
    return () => {
      version++;
      window.removeEventListener("usage-changed", refresh);
      window.removeEventListener("usage-error", failed);
      window.removeEventListener("focus", refresh);
    };
  }, [account, conversation]);
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  return <details className="text-xs text-gray-500 dark:text-gray-400">
    <summary className="cursor-pointer">{account ? "账号用量" : "累计用量"} · {rows.some(r => r.estimated) && "约 "}{total.toLocaleString()} tokens {error}</summary>
    <div className="max-h-44 overflow-auto py-2 leading-6">
      <p>按本机日期统计。未返回用量时按已收到的内容估算，中断时可能偏低。以服务商账单为准。</p>
      {rows.map(row => <p key={row.day + String(row.estimated)}>{row.day} · {row.estimated ? "估算" : "接口返回"} · {row.requests} 次 · 输入 {row.input} / 输出 {row.output} / 合计 {row.total}</p>)}
    </div>
  </details>;
}

import { accountRequest, currentAccountId } from "./data-store";
import type { TokenUsage } from "./token-usage";

export function usageScope() {
  return window.location.pathname.match(/\b(?:chat|group-chat|novel)\/[\w-]+$/)?.[0] ?? "other";
}
export function usageReporter() {
  const scope = usageScope();
  const owner = currentAccountId();
  return async (usage: TokenUsage) => {
    if (!owner || currentAccountId() !== owner) return;
    try {
      await accountRequest("/api/data", { method: "POST", body: JSON.stringify({ action: "usage", scope, ...usage }) });
      window.dispatchEvent(new Event("usage-changed"));
    } catch {
      window.dispatchEvent(new Event("usage-error"));
    }
  };
}

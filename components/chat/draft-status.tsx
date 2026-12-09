"use client";
export default function DraftStatus({status,error,ready,onRetry}:{status:"loading"|"saving"|"saved"|"error";error:string;ready:boolean;onRetry:()=>void}) {
  return <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
    {error ? <><span role="alert" className="text-red-600 dark:text-red-400">{error}</span><button type="button" onClick={onRetry} className="text-blue-600 underline dark:text-blue-400">{ready ? "重试保存草稿" : "重试读取草稿"}</button></> : <span aria-live="polite">{status==='saving'?'草稿正在保存…':status==='loading'?'正在读取草稿…':'草稿已保存'}</span>}
  </div>;
}

"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  parseStructuredResponse,
  isStructuredResponse,
  type ParsedStatusBar,
} from "@/lib/response-parser";

interface Props {
  content: string;
  isUser?: boolean;
}

export default function StructuredMessage({ content, isUser }: Props) {
  if (isUser || !isStructuredResponse(content)) {
    return (
      <div className="prose prose-sm dark:prose-invert max-w-none prose-p:my-1 prose-pre:my-1">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
      </div>
    );
  }

  const parsed = parseStructuredResponse(content);

  return (
    <div className="space-y-3">
      {parsed.sceneHeader && (parsed.sceneHeader.time || parsed.sceneHeader.location) && (
        <div className="scene-header rounded-lg p-3 border">
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
            {parsed.sceneHeader.time && (
              <span className="flex items-center gap-1.5">
                <ClockIcon />
                <span className="font-medium opacity-70">时间</span>
                <span>{parsed.sceneHeader.time}</span>
              </span>
            )}
            {parsed.sceneHeader.location && (
              <span className="flex items-center gap-1.5">
                <LocationIcon />
                <span className="font-medium opacity-70">地点</span>
                <span>{parsed.sceneHeader.location}</span>
              </span>
            )}
          </div>
          {parsed.sceneHeader.event && (
            <div className="mt-2 flex items-start gap-1.5 text-xs">
              <EventIcon />
              <div>
                <span className="font-medium opacity-70">事件</span>
                <span className="ml-1">{parsed.sceneHeader.event}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {parsed.narrative && (
        <div className="prose prose-sm dark:prose-invert max-w-none prose-p:my-1.5 prose-p:leading-[1.8]">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{parsed.narrative}</ReactMarkdown>
        </div>
      )}

      {parsed.statusBars.length > 0 && (
        <div className="space-y-2">
          {parsed.statusBars.map((bar, i) => (
            <StatusBarCard key={i} bar={bar} index={i} />
          ))}
        </div>
      )}

      {parsed.memory && (
        <div className="memory-bar rounded-lg px-3 py-2.5 border">
          <div className="flex items-start gap-2 text-xs">
            <MemoryIcon />
            <div>
              <span className="font-medium opacity-70">记忆</span>
              <span className="ml-1">{parsed.memory}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusBarCard({ bar, index }: { bar: ParsedStatusBar; index: number }) {
  const colors = [
    {
      bg: "from-rose-50 to-pink-50 dark:from-rose-950/30 dark:to-pink-950/20",
      border: "border-rose-200/60 dark:border-rose-800/40",
      accent: "text-rose-500 dark:text-rose-400",
    },
    {
      bg: "from-sky-50 to-cyan-50 dark:from-sky-950/30 dark:to-cyan-950/20",
      border: "border-sky-200/60 dark:border-sky-800/40",
      accent: "text-sky-500 dark:text-sky-400",
    },
    {
      bg: "from-violet-50 to-fuchsia-50 dark:from-violet-950/30 dark:to-fuchsia-950/20",
      border: "border-violet-200/60 dark:border-violet-800/40",
      accent: "text-violet-500 dark:text-violet-400",
    },
    {
      bg: "from-amber-50 to-orange-50 dark:from-amber-950/30 dark:to-orange-950/20",
      border: "border-amber-200/60 dark:border-amber-800/40",
      accent: "text-amber-500 dark:text-amber-400",
    },
  ];
  const c = colors[index % colors.length];

  return (
    <div className={`bg-gradient-to-r ${c.bg} rounded-lg p-3 border ${c.border}`}>
      <div className={`text-xs font-bold ${c.accent} mb-2 flex items-center gap-1.5`}>
        <CharacterIcon />
        {bar.name}
      </div>
      <div className="space-y-1.5">
        {bar.bodyStatus && (
          <div className="flex items-start gap-1.5 text-xs">
            <BodyIcon />
            <div>
              <span className="font-medium text-gray-400 dark:text-gray-500">身体状态 </span>
              <span className="text-gray-700 dark:text-gray-300">{bar.bodyStatus}</span>
            </div>
          </div>
        )}
        {bar.innerThoughts && (
          <div className="flex items-start gap-1.5 text-xs">
            <MindIcon />
            <div>
              <span className="font-medium text-gray-400 dark:text-gray-500">内心OS </span>
              <span className="text-gray-700 dark:text-gray-300">{bar.innerThoughts}</span>
            </div>
          </div>
        )}
        {bar.memo && (
          <div className="flex items-start gap-1.5 text-xs">
            <NoteIcon />
            <div>
              <span className="font-medium text-gray-400 dark:text-gray-500">备忘 </span>
              <span className="text-gray-700 dark:text-gray-300">{bar.memo}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// --- SVG Icons ---

function ClockIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="text-indigo-400 dark:text-indigo-300 shrink-0"
    >
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

function LocationIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="text-purple-400 dark:text-purple-300 shrink-0"
    >
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function EventIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="text-gray-400 dark:text-gray-500 shrink-0 mt-0.5"
    >
      <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" x2="8" y1="13" y2="13" />
      <line x1="16" x2="8" y1="17" y2="17" />
    </svg>
  );
}

function CharacterIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function BodyIcon() {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="text-red-400 dark:text-red-300 shrink-0 mt-0.5"
    >
      <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
    </svg>
  );
}

function MindIcon() {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="text-purple-400 dark:text-purple-300 shrink-0 mt-0.5"
    >
      <path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z" />
      <path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z" />
      <path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4" />
      <path d="M17.599 6.5a3 3 0 0 0 .399-1.375" />
      <path d="M6.003 5.125A3 3 0 0 0 6.401 6.5" />
      <path d="M3.477 10.896a4 4 0 0 1 .585-.396" />
      <path d="M19.938 10.5a4 4 0 0 1 .585.396" />
      <path d="M6 18a4 4 0 0 1-1.967-.516" />
      <path d="M19.967 17.484A4 4 0 0 1 18 18" />
    </svg>
  );
}

function NoteIcon() {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="text-amber-500 dark:text-amber-400 shrink-0 mt-0.5"
    >
      <path d="M15.5 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z" />
      <path d="M14 3v6h6" />
    </svg>
  );
}

function MemoryIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="text-amber-500 dark:text-amber-400 shrink-0 mt-0.5"
    >
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
      <path d="m9 10 2 2 4-4" />
    </svg>
  );
}

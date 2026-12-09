"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

interface Props {
  content: string;
  maxLines?: number;
  label?: string;
  className?: string;
}

export default function CollapsibleText({ content, maxLines = 4, label, className = "" }: Props) {
  const [expanded, setExpanded] = useState(false);
  const lineCount = content.split("\n").length;
  const isLong = lineCount > maxLines || content.length > 200;

  return (
    <div className={className}>
      {label && (
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
          {label}
        </h3>
      )}
      <div className="relative">
        <pre
          className={`text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap font-mono leading-relaxed ${
            !expanded && isLong ? `line-clamp-${maxLines}` : ""
          }`}
          style={
            !expanded && isLong
              ? {
                  display: "-webkit-box",
                  WebkitLineClamp: maxLines,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }
              : {}
          }
        >
          {content}
        </pre>
        {isLong && (
          <button
            onClick={() => setExpanded(!expanded)}
            className="flex items-center gap-1 mt-2 text-xs text-blue-500 dark:text-blue-400 hover:text-blue-600 dark:hover:text-blue-300 transition-colors"
          >
            {expanded ? (
              <>
                <ChevronUp size={12} />
                收起
              </>
            ) : (
              <>
                <ChevronDown size={12} />
                展开全部 ({lineCount} 行)
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}

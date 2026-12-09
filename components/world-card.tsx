"use client";

import Link from "next/link";
import type { World } from "@/lib/types";
import { Trash2 } from "lucide-react";
import { WorldCoverIcon } from "./icons";

interface Props {
  world: World;
  onDelete: (id: string) => void;
}

export default function WorldCard({ world, onDelete }: Props) {
  return (
    <div className="group relative bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 hover:border-blue-300 dark:hover:border-blue-700 transition-colors shadow-sm">
      <Link href={`/worlds/${world.id}`} className="block p-5 pr-14">
        <div className="mb-3"><WorldCoverIcon iconId={world.coverEmoji} size={28} /></div>
        <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-1">{world.name}</h3>
        {world.description && (
          <p className="text-sm text-gray-500 dark:text-gray-400 line-clamp-2">{world.description}</p>
        )}
      </Link>
      <button
        onClick={(e) => {
          e.preventDefault();
          onDelete(world.id);
        }}
        aria-label={`删除世界观 ${world.name}`}
        title="删除世界观"
        className="absolute top-3 right-3 p-2 hover:bg-red-100 dark:hover:bg-red-900/30 rounded-lg text-red-500 transition-opacity"
      >
        <Trash2 size={14} />
      </button>
    </div>
  );
}

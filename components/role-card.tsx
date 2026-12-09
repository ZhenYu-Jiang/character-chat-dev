"use client";

import Link from "next/link";
import type { Role } from "@/lib/types";
import { MessageSquare, Trash2 } from "lucide-react";
import { RoleAvatar } from "./icons";

interface Props {
  role: Role;
  worldId: string;
  onDelete: (id: string) => void;
}

export default function RoleCard({ role, worldId, onDelete }: Props) {
  return (
    <div className="group relative bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 hover:border-blue-300 dark:hover:border-blue-700 transition-colors shadow-sm">
      <Link href={`/worlds/${worldId}/roles/${role.id}`} className="block p-5 pr-20">
        <div className="flex items-start gap-3">
          <RoleAvatar color={role.avatar || "#6b7280"} name={role.name} size={40} />
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-1">{role.name}</h3>
            {role.description && (
              <p className="text-sm text-gray-500 dark:text-gray-400 line-clamp-2">{role.description}</p>
            )}
            {role.tags.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {role.tags.map((tag) => (
                  <span
                    key={tag}
                    className="px-2 py-0.5 text-xs bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded-full"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </Link>
      <div className="absolute top-3 right-3 flex gap-1">
        <Link
          href={`/worlds/${worldId}/roles/${role.id}/chat/new`}
          className="p-1.5 hover:bg-blue-100 dark:hover:bg-blue-900/30 rounded-lg text-blue-500"
          title="开始对话"
        >
          <MessageSquare size={14} />
        </Link>
        <button
          onClick={(e) => {
            e.preventDefault();
            onDelete(role.id);
          }}
          aria-label={`删除角色 ${role.name}`}
          title="删除角色"
          className="p-2 hover:bg-red-100 dark:hover:bg-red-900/30 rounded-lg text-red-500"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

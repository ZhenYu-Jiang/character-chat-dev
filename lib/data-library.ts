export const libraryKinds = ["world", "role", "conversation", "group", "novel", "lorebook", "scenario"] as const;
export type LibraryKind = typeof libraryKinds[number];
export interface LibraryItem {
  id: string;
  kind: LibraryKind;
  name: string;
  worldId?: string;
  roleId?: string;
  mode?: "chat" | "story";
  updatedAt: string | Date | null;
}
export interface DataLibrary {
  items: LibraryItem[];
  counts: Record<LibraryKind, number>;
  messages: number;
  chapters: number;
}

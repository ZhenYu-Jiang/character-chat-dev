"use client";

import { create } from "zustand";
import type { World, Role, Conversation, Settings, GroupConversation } from "./types";

interface AppState {
  currentWorld: World | null;
  currentRole: Role | null;
  currentConversation: Conversation | null;
  currentGroupConversation: GroupConversation | null;
  settings: Settings | null;
  sidebarOpen: boolean;

  setCurrentWorld: (world: World | null) => void;
  setCurrentRole: (role: Role | null) => void;
  setCurrentConversation: (conv: Conversation | null) => void;
  setCurrentGroupConversation: (conv: GroupConversation | null) => void;
  setSettings: (settings: Settings) => void;
  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
}

export const useAppStore = create<AppState>((set) => ({
  currentWorld: null,
  currentRole: null,
  currentConversation: null,
  currentGroupConversation: null,
  settings: null,
  sidebarOpen: true,

  setCurrentWorld: (world) => set({ currentWorld: world }),
  setCurrentRole: (role) => set({ currentRole: role }),
  setCurrentConversation: (conv) => set({ currentConversation: conv }),
  setCurrentGroupConversation: (conv) => set({ currentGroupConversation: conv }),
  setSettings: (settings) => set({ settings }),
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
}));

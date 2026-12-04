import { create } from "zustand";
import type { Collection, Project } from "../core/types";

export type Page = "tasks" | "notes" | "diagrams" | "diagram" | "network" | "projects" | "project" | "trash" | "settings";

export interface Route {
  page: Page;
  id?: string;
}

export interface Toast {
  id: number;
  kind: "info" | "success" | "warning" | "error";
  message: string;
  action?: { label: string; run: () => void };
}

export interface EditorTarget {
  collection: Exclude<Collection, "inbox" | "diagrams">;
  id: string;
}

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}

interface UiState {
  route: Route;
  sidebarCollapsed: boolean;
  toggleSidebar(): void;
  editor: EditorTarget | null;
  paletteOpen: boolean;
  shortcutsOpen: boolean;
  setShortcuts(open: boolean): void;
  tourOpen: boolean;
  setTour(open: boolean): void;
  toasts: Toast[];
  confirmReq: ConfirmRequest | null;
  projectDraft: Project | null;
  setProjectDraft(p: Project | null): void;
  navigate(route: Route): void;
  openEditor(target: EditorTarget | null): void;
  setPalette(open: boolean): void;
  toast(kind: Toast["kind"], message: string, action?: Toast["action"]): void;
  dismiss(id: number): void;
  confirm(req: Omit<ConfirmRequest, "resolve">): Promise<boolean>;
}

let toastSeq = 1;

const readCollapsed = () => {
  try {
    return localStorage.getItem("ph-sidebar-collapsed") === "1";
  } catch {
    return false;
  }
};

export const useUi = create<UiState>((set, get) => ({
  route: { page: "tasks" },
  sidebarCollapsed: readCollapsed(),
  toggleSidebar: () => {
    const v = !get().sidebarCollapsed;
    try {
      localStorage.setItem("ph-sidebar-collapsed", v ? "1" : "0");
    } catch {
      /* solo interfaccia */
    }
    set({ sidebarCollapsed: v });
  },
  editor: null,
  paletteOpen: false,
  shortcutsOpen: false,
  setShortcuts: (shortcutsOpen) => set({ shortcutsOpen }),
  tourOpen: false,
  setTour: (tourOpen) => set({ tourOpen }),
  toasts: [],
  confirmReq: null,
  projectDraft: null,
  setProjectDraft: (projectDraft) => set({ projectDraft }),
  navigate: (route) => set({ route, paletteOpen: false }),
  openEditor: (editor) => set({ editor }),
  setPalette: (paletteOpen) => set({ paletteOpen }),
  toast: (kind, message, action) => {
    const id = toastSeq++;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, message, action }] }));
    setTimeout(() => get().dismiss(id), action ? 7000 : kind === "error" ? 8000 : 3500);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  confirm: (req) =>
    new Promise<boolean>((resolve) => {
      set({
        confirmReq: {
          ...req,
          resolve: (ok) => {
            set({ confirmReq: null });
            resolve(ok);
          },
        },
      });
    }),
}));

export const toast = (kind: Toast["kind"], message: string, action?: Toast["action"]) => useUi.getState().toast(kind, message, action);

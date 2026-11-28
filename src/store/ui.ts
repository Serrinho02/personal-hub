import { create } from "zustand";
import type { Collection, HubEvent, Project } from "../core/types";

export type Page =
  | "today"
  | "inbox"
  | "tasks"
  | "upcoming"
  | "waiting"
  | "calendar"
  | "projects"
  | "project"
  | "notes"
  | "diagrams"
  | "diagram"
  | "review"
  | "stats"
  | "trash"
  | "settings";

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
  danger?: boolean;
  resolve: (ok: boolean) => void;
}

interface UiState {
  route: Route;
  editor: EditorTarget | null;
  paletteOpen: boolean;
  briefingOpen: boolean;
  toasts: Toast[];
  confirmReq: ConfirmRequest | null;
  eventDraft: HubEvent | null;
  projectDraft: Project | null;
  setEventDraft(e: HubEvent | null): void;
  setProjectDraft(p: Project | null): void;
  navigate(route: Route): void;
  openEditor(target: EditorTarget | null): void;
  setPalette(open: boolean): void;
  setBriefing(open: boolean): void;
  toast(kind: Toast["kind"], message: string, action?: Toast["action"]): void;
  dismiss(id: number): void;
  confirm(req: Omit<ConfirmRequest, "resolve">): Promise<boolean>;
}

let toastSeq = 1;

export const useUi = create<UiState>((set, get) => ({
  route: { page: "today" },
  editor: null,
  paletteOpen: false,
  briefingOpen: false,
  toasts: [],
  confirmReq: null,
  eventDraft: null,
  projectDraft: null,
  setEventDraft: (eventDraft) => set({ eventDraft }),
  setProjectDraft: (projectDraft) => set({ projectDraft }),
  navigate: (route) => set({ route, paletteOpen: false }),
  openEditor: (editor) => set({ editor }),
  setPalette: (paletteOpen) => set({ paletteOpen }),
  setBriefing: (briefingOpen) => set({ briefingOpen }),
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

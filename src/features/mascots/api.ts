import { call } from "@/shared/api/ipc";
import type { MascotMeta, MascotProject } from "./engine/format";

export const mascotsApi = {
  list: () => call<MascotMeta[]>("mascots_list"),
  get: (id: string) => call<MascotProject>("mascot_get", { id }),
  getActive: () => call<MascotProject | null>("mascot_get_active"),
  save: (project: MascotProject) => call<MascotMeta>("mascot_save", { project }),
  duplicate: (id: string) => call<MascotMeta>("mascot_duplicate", { id }),
  remove: (id: string) => call<void>("mascot_delete", { id }),
  exportToFile: (id: string) => call<string | null>("mascot_export", { id }),
  importFromFile: () => call<MascotMeta | null>("mascot_import"),
  /** Shows the mascot now. Without `durationMs` it stays for the configured display time. */
  preview: (event: string, message?: string, mascotId?: string, durationMs?: number) =>
    call<void>("mascot_preview", { event, message: message ?? null, mascotId: mascotId ?? null, durationMs: durationMs ?? null }),
  hide: () => call<void>("mascot_hide"),
  restoreSamples: () => call<number>("mascots_restore_samples"),
  pause: (minutes: number) => call<void>("mascot_pause", { minutes }),
  openStudio: (mascotId?: string) => call<void>("open_studio", { mascotId: mascotId ?? null }),
};

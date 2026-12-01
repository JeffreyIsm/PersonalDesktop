import { call } from "@/shared/api/ipc";
import type { HistoryDay, Routine, RoutineInput, RoutineView } from "@/shared/types";

export const routinesApi = {
  all: () => call<RoutineView[]>("routines_list"),
  create: (input: RoutineInput) => call<Routine>("routine_create", { input }),
  update: (id: string, input: RoutineInput) => call<Routine>("routine_update", { id, input }),
  setEnabled: (id: string, enabled: boolean) => call<Routine>("routine_set_enabled", { id, enabled }),
  remove: (id: string) => call<void>("routine_delete", { id }),
  reorder: (ids: string[]) => call<void>("routines_reorder", { ids }),
  setCompleted: (id: string, completed: boolean, date?: string) =>
    call<void>("routine_set_completed", { id, completed, date: date ?? null }),
  history: (id: string, days: number) => call<HistoryDay[]>("routine_history", { id, days }),
};

export function toInput(r: Routine): RoutineInput {
  return {
    title: r.title,
    description: r.description,
    icon: r.icon,
    color: r.color,
    schedule: r.schedule,
    reminderTime: r.reminderTime,
    enabled: r.enabled,
    mascotMessage: r.mascotMessage,
  };
}

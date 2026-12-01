import { call } from "@/shared/api/ipc";
import type { Task, TaskInput, TaskList } from "@/shared/types";

export interface ListInput {
  name: string;
  color: string;
  icon: string;
}

export const tasksApi = {
  lists: () => call<TaskList[]>("lists_list"),
  createList: (input: ListInput) => call<TaskList>("list_create", { input }),
  updateList: (id: string, input: ListInput) => call<TaskList>("list_update", { id, input }),
  deleteList: (id: string) => call<void>("list_delete", { id }),
  reorderLists: (ids: string[]) => call<void>("lists_reorder", { ids }),
  all: () => call<Task[]>("tasks_list"),
  create: (input: TaskInput) => call<Task>("task_create", { input }),
  update: (id: string, input: TaskInput) => call<Task>("task_update", { id, input }),
  setCompleted: (id: string, completed: boolean) => call<Task>("task_set_completed", { id, completed }),
  remove: (id: string) => call<void>("task_delete", { id }),
  reorder: (listId: string, ids: string[]) => call<void>("tasks_reorder", { listId, ids }),
};

export function toInput(t: Task): TaskInput {
  return {
    listId: t.listId,
    title: t.title,
    notes: t.notes,
    priority: t.priority,
    dueDate: t.dueDate,
    dueTime: t.dueTime,
    remindOffsetMinutes: t.remindOffsetMinutes,
    checklist: t.checklist,
  };
}

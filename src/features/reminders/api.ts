import { call } from "@/shared/api/ipc";
import type { Alert, MissedAlert, Reminder, ReminderInput } from "@/shared/types";

export const remindersApi = {
  all: () => call<Reminder[]>("reminders_list"),
  create: (input: ReminderInput) => call<Reminder>("reminder_create", { input }),
  update: (id: string, input: ReminderInput) => call<Reminder>("reminder_update", { id, input }),
  remove: (id: string) => call<void>("reminder_delete", { id }),
  setDismissed: (id: string, dismissed: boolean) => call<void>("reminder_set_dismissed", { id, dismissed }),
  snooze: (alert: Alert, minutes: number) => call<void>("alert_snooze", { alert, minutes }),
  dismissAlert: (alert: Alert) => call<void>("alert_dismiss", { alert }),
  missed: () => call<MissedAlert[]>("missed_list"),
  dismissMissed: (key: string) => call<void>("missed_dismiss", { key }),
};

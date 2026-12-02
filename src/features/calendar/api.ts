import { call } from "@/shared/api/ipc";
import type { CalendarRange } from "@/shared/types";

export const calendarApi = {
  /** Tasks, events and routine occurrences between two local dates (inclusive). */
  range: (from: string, to: string) => call<CalendarRange>("calendar_range", { from, to }),
};

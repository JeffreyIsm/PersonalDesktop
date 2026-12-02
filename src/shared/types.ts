/** DTOs mirrored from the Rust backend (camelCase via serde). */

export interface TaskList {
  id: string;
  name: string;
  color: string;
  icon: string;
  sortOrder: number;
  createdAt: string;
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export type Priority = 0 | 1 | 2 | 3;

export interface Task {
  id: string;
  listId: string;
  title: string;
  notes: string;
  priority: Priority;
  dueDate: string | null;
  dueTime: string | null;
  remindOffsetMinutes: number | null;
  checklist: ChecklistItem[];
  completedAt: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface TaskInput {
  listId: string;
  title: string;
  notes: string;
  priority: Priority;
  dueDate: string | null;
  dueTime: string | null;
  remindOffsetMinutes: number | null;
  checklist: ChecklistItem[];
}

export type Schedule =
  | { kind: "daily" }
  | { kind: "weekly"; weekday: number }
  | { kind: "weekdays"; days: number[] }
  | { kind: "interval"; everyDays: number; startDate: string }
  | { kind: "monthly"; day: number };

export interface Routine {
  id: string;
  title: string;
  description: string;
  icon: string;
  color: string;
  schedule: Schedule;
  reminderTime: string | null;
  enabled: boolean;
  mascotMessage: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface RoutineView extends Routine {
  scheduledToday: boolean;
  completedToday: boolean;
  nextDate: string | null;
  streak: number;
  completionRate: number;
}

export interface RoutineInput {
  title: string;
  description: string;
  icon: string;
  color: string;
  schedule: Schedule;
  reminderTime: string | null;
  enabled: boolean;
  mascotMessage: string | null;
}

export interface HistoryDay {
  date: string;
  scheduled: boolean;
  completed: boolean;
}

export interface DayProgress {
  date: string;
  total: number;
  done: number;
}

export type ReminderKind = "reminder" | "event";

export interface Reminder {
  id: string;
  title: string;
  notes: string;
  kind: ReminderKind;
  startsAt: string;
  offsets: number[];
  dismissed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ReminderInput {
  title: string;
  notes: string;
  kind: ReminderKind;
  startsAt: string;
  offsets: number[];
}

export type AlertSource = "task" | "routine" | "reminder";

export interface Alert {
  key: string;
  source: AlertSource;
  sourceId: string;
  title: string;
  body: string;
  mascotEvent: string;
  dueAt?: string;
  subject?: string;
}

export interface MissedAlert {
  key: string;
  source: AlertSource;
  sourceId: string;
  /** The task/routine/event name. */
  title: string;
  body: string;
  dueAt: string;
  missedAt: string;
  reason: string;
}

export interface DailyOverview {
  date: string;
  tasks: Task[];
  routines: RoutineView[];
  events: Reminder[];
  missed: MissedAlert[];
  week: DayProgress[];
}

/** One scheduled day of a routine (Calendar view). */
export interface RoutineOccurrence {
  routineId: string;
  title: string;
  icon: string;
  color: string;
  date: string;
  time: string | null;
  completed: boolean;
  /** Why its reminder was missed, when known. */
  reason: string | null;
}

/** A task or event reminder that was missed on a given day. */
export interface CalendarMissed {
  date: string;
  source: AlertSource;
  sourceId: string;
  title: string;
  time: string | null;
  reason: string | null;
}

export interface CalendarRange {
  from: string;
  to: string;
  tasks: Task[];
  events: Reminder[];
  routines: RoutineOccurrence[];
  missed: CalendarMissed[];
}

export interface MascotSettings {
  enabled: boolean;
  activeMascotId: string | null;
  scale: number;
  position: "bottom-right" | "bottom-left" | "top-right" | "top-left" | "random";
  monitor: string;
  offsetX: number;
  offsetY: number;
  displaySeconds: number;
  avoidFullscreen: boolean;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  scheduled: {
    /** Appear for routines, timed tasks, events and reminders. */
    enabled: boolean;
    celebrateCompletions: boolean;
  };
  random: {
    enabled: boolean;
    minMinutesBetween: number;
    maxPerDay: number;
    activeStart: string;
    activeEnd: string;
    cooldownAfterDismissMinutes: number;
    mentionUnfinished: boolean;
    messages: string[];
  };
  sound: {
    enabled: boolean;
    volume: number;
    randomVisits: boolean;
    clicks: boolean;
    /** Sound id per moment; "none" = silent. */
    picks: Record<string, string>;
  };
}

export interface AppSettings {
  theme: "dark" | "light" | "system";
  accent: string;
  windowOpacity: number;
  alwaysOnTop: boolean;
  closeToTray: boolean;
  launchAtStartup: boolean;
  startMinimized: boolean;
  globalShortcut: string;
  defaultEventOffsets: number[];
  snoozeMinutes: number;
  mascot: MascotSettings;
}

export interface AppInfo {
  version: string;
  platform: string;
  dataDir: string;
  mascotsDir: string;
}

export type AppearanceKind = "scheduled" | "random" | "celebration" | "preview";

export interface Appearance {
  id: string;
  kind: AppearanceKind;
  mascotId: string | null;
  event: string;
  message: string;
  alert: Alert | null;
  durationMs: number;
  /** Corner the overlay is anchored to for this visit. */
  corner: string;
}

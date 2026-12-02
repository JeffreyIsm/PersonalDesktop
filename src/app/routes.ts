import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { CalendarCheck, CalendarClock, CalendarDays, ListChecks, Repeat, Settings, Sparkles, type LucideIcon } from "lucide-react";

export interface AppRoute {
  id: string;
  label: string;
  icon: LucideIcon;
  component: LazyExoticComponent<ComponentType>;
}

/**
 * Navigation registry. A new feature module adds one entry here and nothing
 * else in the shell needs to change. (Future: notes, ai, automation.)
 */
export const ROUTES: AppRoute[] = [
  { id: "daily", label: "Daily", icon: CalendarCheck, component: lazy(() => import("@/features/daily/DailyPage")) },
  { id: "calendar", label: "Calendar", icon: CalendarDays, component: lazy(() => import("@/features/calendar/CalendarPage")) },
  { id: "tasks", label: "Tasks", icon: ListChecks, component: lazy(() => import("@/features/tasks/TasksPage")) },
  { id: "routines", label: "Routines", icon: Repeat, component: lazy(() => import("@/features/routines/RoutinesPage")) },
  { id: "events", label: "Events", icon: CalendarClock, component: lazy(() => import("@/features/reminders/EventsPage")) },
  { id: "mascots", label: "Mascots", icon: Sparkles, component: lazy(() => import("@/features/mascots/MascotsPage")) },
  { id: "settings", label: "Settings", icon: Settings, component: lazy(() => import("@/features/settings/SettingsPage")) },
];

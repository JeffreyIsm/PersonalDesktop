import { WEEKDAYS_SHORT, dateLabel } from "@/shared/lib/dates";
import type { Schedule } from "@/shared/types";

export function scheduleLabel(s: Schedule): string {
  switch (s.kind) {
    case "daily":
      return "Every day";
    case "weekly":
      return `Every ${WEEKDAYS_SHORT[s.weekday - 1]}`;
    case "weekdays": {
      const d = [...s.days].sort();
      if (d.join() === "1,2,3,4,5") return "Weekdays";
      if (d.join() === "6,7") return "Weekends";
      return d.map((x) => WEEKDAYS_SHORT[x - 1]).join(" · ");
    }
    case "interval":
      return s.everyDays === 1 ? "Every day" : `Every ${s.everyDays} days`;
    case "monthly":
      return `Monthly on day ${s.day}`;
  }
}

export function nextLabel(next: string | null): string {
  return next ? `Next: ${dateLabel(next)}` : "Not scheduled";
}

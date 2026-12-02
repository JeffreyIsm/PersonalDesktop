import { describe, expect, it } from "vitest";
import { dayEntries, groupByDay, monthGrid, monthStart, shiftMonth, type DayItems } from "./grid";
import type { CalendarRange } from "@/shared/types";

describe("calendar grid", () => {
  it("covers whole Monday-first weeks", () => {
    const dec = monthGrid("2026-12-01"); // starts on a Tuesday
    expect(dec).toHaveLength(35);
    expect(dec[0]).toBe("2026-11-30");
    expect(dec.at(-1)).toBe("2027-01-03");
    expect(monthGrid("2027-02-01")).toHaveLength(28); // Mon 1st, 28 days
  });

  it("moves between months across year ends", () => {
    expect(monthStart("2026-12-19")).toBe("2026-12-01");
    expect(shiftMonth("2026-12-01", 1)).toBe("2027-01-01");
    expect(shiftMonth("2027-01-01", -1)).toBe("2026-12-01");
  });

  it("buckets items by local date", () => {
    const start = new Date(2026, 11, 5, 9, 30).toISOString();
    const range = {
      from: "2026-11-30",
      to: "2027-01-03",
      tasks: [{ id: "t", dueDate: "2026-12-05" }],
      events: [{ id: "e", startsAt: start }],
      routines: [{ routineId: "r", date: "2026-12-06" }],
      missed: [],
    } as unknown as CalendarRange;
    const days = groupByDay(range);
    expect(days.get("2026-12-05")?.tasks).toHaveLength(1);
    expect(days.get("2026-12-05")?.events).toHaveLength(1);
    expect(days.get("2026-12-06")?.routines).toHaveLength(1);
  });

  it("marks past misses and keeps reminders for deleted items", () => {
    const day = {
      tasks: [{ id: "t1", title: "Essay", completedAt: null }],
      events: [],
      routines: [
        { routineId: "r1", title: "Read", completed: true },
        { routineId: "r2", title: "Run", completed: false },
      ],
      missed: [{ source: "reminder", sourceId: "gone", title: "Dentist" }],
    } as unknown as DayItems;
    const past = dayEntries(day, "2026-12-01", "2026-12-02", ["tasks", "events", "routines"]);
    expect(past.map((e) => [e.title, e.state])).toEqual([
      ["Read", "done"],
      ["Run", "missed"],
      ["Essay", "missed"],
      ["Dentist", "missed"],
    ]);
    const future = dayEntries(day, "2026-12-03", "2026-12-02", ["routines"]);
    expect(future.map((e) => e.state)).toEqual(["done", "open"]);
  });
});

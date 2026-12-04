import { nextDay } from "../../lib/resources";

export type CalendarBlock = {
  id: string;
  title: string;
  start: { date?: string; dateTime?: string };
  end: { date?: string; dateTime?: string };
};
const london = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const dateOf = (value: CalendarBlock["start"]) =>
  value.date || london.format(new Date(value.dateTime!));

// A London midnight is either midnight UTC or 23:00 UTC the preceding day.
function midnight(date: string) {
  const utc = Date.parse(date);
  const summer = utc - 3600000;
  return london.format(summer) === date ? summer : utc;
}
export function calendarSchedule(
  events: CalendarBlock[],
  daily: number,
  from: string,
  to: string,
) {
  const intervals = new Map<string, [number, number][]>();
  const allDay = new Set<string>();
  for (const event of events) {
    let day = dateOf(event.start);
    if (day < from) day = from;
    if (event.start.date) {
      for (; day < event.end.date! && day <= to; day = nextDay(day))
        allDay.add(day);
    } else {
      const start = Date.parse(event.start.dateTime!),
        end = Date.parse(event.end.dateTime!);
      for (; day <= to && midnight(day) < end; day = nextDay(day)) {
        const a = Math.max(start, midnight(day)),
          b = Math.min(end, midnight(nextDay(day)));
        if (b <= a) continue;
        const list = intervals.get(day) || [];
        list.push([a, b]);
        intervals.set(day, list);
      }
    }
  }
  const schedule: Record<string, number> = {};
  for (const date of [...new Set([...intervals.keys(), ...allDay])].sort()) {
    let covered = 0,
      until = 0;
    for (const [start, end] of (intervals.get(date) || []).sort(
      (a, b) => a[0] - b[0],
    )) {
      covered += Math.max(0, end - Math.max(start, until));
      until = Math.max(until, end);
    }
    schedule[date] = Math.max(allDay.has(date) ? daily : 0, covered / 3600000);
  }
  return schedule;
}

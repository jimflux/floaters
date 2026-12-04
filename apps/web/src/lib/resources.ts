export interface Day {
  date: string;
  working: boolean;
  booked: number;
}
export interface Snapshot {
  timeOff?: { id: string; start: string; end: string; note: string }[];
  revision?: string | null;
  format: string;
  asOf: string;
  capacity: number | null;
  days: Day[];
  unpaced: number;
}
export interface Booking {
  id: string;
  name: string;
  start: string;
  end: string;
  hours: number;
  kind: "work" | "leave";
}
export interface Plan {
  weekdays?: number[];
  daily: number;
  bookings: Booking[];
  snapshot: Snapshot | null;
}

export const nextDay = (day: string, count = 1) =>
  new Date(Date.parse(day) + count * 86400000).toISOString().slice(0, 10);
export function validDay(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    nextDay(value, 0) === value
  );
}
export function parseSnapshot(value: Snapshot): Snapshot {
  if (
    value?.format !== "burnbar-capacity-v1" ||
    !validDay(value.asOf) ||
    !(
      value.capacity === null ||
      (Number.isFinite(value.capacity) &&
        value.capacity > 0 &&
        value.capacity <= 24)
    ) ||
    !Number.isInteger(value.unpaced) ||
    value.unpaced < 0 ||
    !Array.isArray(value.days) ||
    !value.days.length ||
    value.days.length > 731 ||
    !value.days.every(
      (d, i) =>
        d?.date === nextDay(value.asOf, i) &&
        typeof d.working === "boolean" &&
        Number.isFinite(d.booked) &&
        d.booked >= 0,
    )
  )
    throw new Error("BurnBar returned an invalid forecast.");
  return value;
}
export function forecast(
  plan: Plan,
  from: string,
  to: string,
  overlap: number,
) {
  const imported = new Map(plan.snapshot?.days.map((d) => [d.date, d]));
  const work = plan.bookings.filter(
    (b) => b.kind === "work" && b.start <= to && b.end >= from,
  );
  const leave = plan.bookings.filter((b) => b.kind === "leave");
  function available(date: string) {
    const weekday = new Date(date).getUTCDay();
    const working =
      imported.get(date)?.working ??
      (plan.weekdays ?? [1, 2, 3, 4, 5]).includes(weekday);
    return working && !leave.some((b) => b.start <= date && date <= b.end);
  }
  const daily = new Map<string, number>();
  let unscheduled = 0;
  for (const b of work) {
    const dates: string[] = [];
    for (let d = b.start; d <= b.end; d = nextDay(d))
      if (available(d)) dates.push(d);
    if (!dates.length) unscheduled += b.hours;
    for (const d of dates)
      daily.set(d, (daily.get(d) || 0) + b.hours / dates.length);
  }
  const days = [];
  for (let d = from; d <= to; d = nextDay(d)) {
    const capacity = available(d) ? plan.daily : 0;
    const booked = (daily.get(d) || 0) + (imported.get(d)?.booked || 0);
    days.push({
      date: d,
      capacity,
      booked,
      free: Math.max(0, capacity - booked),
      parallel: Math.min(capacity, booked, overlap),
      excess: Math.max(0, booked - capacity),
    });
  }
  return { days, unscheduled };
}

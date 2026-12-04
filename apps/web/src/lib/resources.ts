export interface Day {
  date: string;
  working: boolean;
  booked: number;
  targets?: Record<string, number>;
}
export interface Snapshot {
  clients?: {
    id: string;
    name: string;
    hoursPerDay?: number;
    monthly: boolean;
    monthlyBudgets?: Record<string, number>;
    logged: number;
    commitment: number;
  }[];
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
  allocations?: Record<string, { hours: number; pins: Record<string, number> }>;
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
    (b) =>
      b.kind === "work" &&
      b.start.slice(0, 7) <= to.slice(0, 7) &&
      b.end.slice(0, 7) >= from.slice(0, 7),
  );
  const leave = plan.bookings.filter((b) => b.kind === "leave");
  function available(date: string) {
    const weekday = new Date(date).getUTCDay();
    const working =
      imported.get(date)?.working ??
      (plan.weekdays ?? [1, 2, 3, 4, 5]).includes(weekday);
    return working && !leave.some((b) => b.start <= date && date <= b.end);
  }
  type Client = {
    id: string;
    name: string;
    unit: number;
    baseline: Map<string, number>;
    logged: number;
    commitment?: number;
  };
  const clients: Client[] = (plan.snapshot?.clients ?? []).map((c) => ({
    id: "burn:" + c.id,
    name: c.name,
    unit: c.hoursPerDay || plan.daily || 1,
    logged:
      c.monthly && plan.snapshot.asOf.slice(0, 7) === from.slice(0, 7)
        ? c.logged
        : 0,
    commitment:
      c.monthlyBudgets?.[from.slice(0, 7)] ??
      (c.monthly && plan.snapshot.asOf.slice(0, 7) === from.slice(0, 7)
        ? c.commitment
        : undefined),
    baseline: new Map(
      plan.snapshot.days.map((d) => [d.date, d.targets?.[c.id] || 0]),
    ),
  }));
  const daily = new Map<string, number>();
  let unscheduled = 0;
  for (const b of work) {
    const dates: string[] = [];
    for (let d = b.start; d <= b.end; d = nextDay(d))
      if (available(d)) dates.push(d);
    if (!dates.length && b.start <= to && b.end >= from) unscheduled += b.hours;
    clients.push({
      id: "local:" + b.id,
      name: b.name,
      unit: plan.daily || 1,
      logged: 0,
      baseline: new Map(dates.map((d) => [d, b.hours / dates.length])),
    });
  }
  const rows = clients.map((client) => {
    const weeks: Record<
      string,
      {
        hours: number;
        base: number;
        pins: Record<string, number>;
        unplaced: number;
      }
    > = {};

    const dailyHours: Record<string, number> = {};
    const monthStart = from.slice(0, 7) + "-01";
    const monthEnd = new Date(Date.UTC(+to.slice(0, 4), +to.slice(5, 7), 0))
      .toISOString()
      .slice(0, 10);
    for (let d = monthStart; d <= monthEnd;) {
      const key = weekKey(d);
      const dates: string[] = [];
      while (d <= monthEnd && weekKey(d) === key) {
        dates.push(d);
        d = nextDay(d);
      }
      const active = dates.filter(
        (x) => !plan.snapshot || x >= plan.snapshot.asOf,
      );
      const base = active.reduce(
        (n, x) => n + (client.baseline.get(x) || 0),
        0,
      );
      const edit = plan.allocations?.[client.id + "|" + key];
      const pins = Object.fromEntries(
        active.filter((x) => edit?.pins[x] > 0).map((x) => [x, edit.pins[x]]),
      );
      const placed = Object.values(pins).reduce((n, h) => n + h, 0);
      const elapsed =
        edit && plan.snapshot
          ? Object.entries(edit.pins).reduce(
              (sum, [date, h]) => sum + (date < plan.snapshot.asOf ? h : 0),
              0,
            )
          : 0;
      const hours = edit ? Math.max(edit.hours - elapsed, placed) : base;
      const unplaced = Math.max(0, hours - placed);
      weeks[key] = { hours, base, pins, unplaced };
      const booking =
        !edit && client.id.startsWith("local:")
          ? work.find((b) => "local:" + b.id === client.id)
          : undefined;
      const eligible = active.filter(
        (x) =>
          available(x) &&
          (!booking || (booking.start <= x && x <= booking.end)),
      );
      const openDates = eligible.filter((x) => !pins[x]);
      const flexibleDates = openDates.length ? openDates : eligible;
      if (edit && !eligible.length && active.some((x) => x >= from && x <= to))
        unscheduled += unplaced;
      for (const x of active) {
        const h = edit
          ? (pins[x] || 0) +
            (flexibleDates.includes(x) ? unplaced / flexibleDates.length : 0)
          : client.baseline.get(x) || 0;

        dailyHours[x] = h;
        daily.set(x, (daily.get(x) || 0) + h);
      }
    }
    return { ...client, weeks, dailyHours };
  });
  const days = [];
  for (let d = from; d <= to; d = nextDay(d)) {
    const capacity = available(d) ? plan.daily : 0;
    const importedDay = imported.get(d);
    const named = (plan.snapshot?.clients ?? []).reduce(
      (n, c) => n + (importedDay?.targets?.[c.id] || 0),
      0,
    );
    const booked =
      (daily.get(d) || 0) + Math.max(0, (importedDay?.booked || 0) - named);
    days.push({
      date: d,
      capacity,
      booked,
      free: Math.max(0, capacity - booked),
      parallel: Math.min(capacity, booked, overlap),
      excess: Math.max(0, booked - capacity),
    });
  }
  return { days, unscheduled, rows };
}

export function weekKey(date: string) {
  return (
    date.slice(0, 7) +
    "/" +
    nextDay(date, -((new Date(date).getUTCDay() + 6) % 7))
  );
}

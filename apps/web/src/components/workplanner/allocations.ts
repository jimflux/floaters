import {
  forecast,
  weekKey,
  type Plan,
  type Booking,
} from "../../lib/resources";

export function identity(booking: Booking | undefined, fallback: string) {
  if (!booking) return { client: fallback, job: "" };
  if (booking.client) return { client: booking.client, job: booking.job || "" };
  const [client, ...rest] = booking.name.split(" · ");
  return { client, job: rest.join(" · ") };
}

// Pin the two affected weeks to their current distribution so that moving a
// flexible hour doesn't also redistribute another day's work.
export function transfer(
  plan: Plan,
  rowId: string,
  from: string,
  to: string,
  hours: number,
) {
  const allocations = { ...plan.allocations };
  const booking = plan.bookings.find((b) => "local:" + b.id === rowId);
  const source = forecast(plan, from, from, 0).rows.find((r) => r.id === rowId);
  const available = source?.dailyHours[from] || 0;
  if (!Number.isFinite(hours) || hours <= 0 || hours > available || from === to)
    return plan;
  if (booking?.googleEventIds) return plan;
  if (
    booking?.fixed &&
    booking.schedule &&
    !Object.keys(allocations).some((key) => key.startsWith(rowId + "|"))
  ) {
    const schedule = { ...booking.schedule };
    schedule[from] -= hours;
    if (schedule[from] <= 0) delete schedule[from];
    schedule[to] = (schedule[to] || 0) + hours;
    const dates = Object.keys(schedule).sort();
    return {
      ...plan,
      bookings: plan.bookings.map((b) =>
        b === booking
          ? { ...b, schedule, start: dates[0], end: dates.at(-1) }
          : b,
      ),
    };
  }
  for (const key of new Set([weekKey(from), weekKey(to)])) {
    const date = key === weekKey(from) ? from : to;
    const row =
      key === weekKey(from)
        ? source
        : forecast(plan, date, date, 0).rows.find((r) => r.id === rowId);
    const pins = { ...allocations[rowId + "|" + key]?.pins };
    for (const [day, value] of Object.entries(row?.dailyHours || {})) {
      if (weekKey(day) === key) pins[day] = value;
    }
    if (weekKey(from) === key) pins[from] -= hours;
    if (weekKey(to) === key) pins[to] = (pins[to] || 0) + hours;
    allocations[rowId + "|" + key] = {
      hours: Object.values(pins).reduce((a, b) => a + b, 0),
      pins,
    };
  }
  if (!booking) return { ...plan, allocations };
  const parallelHours = {
    ...(booking.parallelHours ?? { [booking.start]: booking.overlap || 0 }),
  };
  const movingParallel =
    (Math.min(available, parallelHours[from] || 0) * hours) / available;
  parallelHours[from] = (parallelHours[from] || 0) - movingParallel;
  parallelHours[to] = (parallelHours[to] || 0) + movingParallel;
  return {
    ...plan,
    allocations,
    bookings: plan.bookings.map((b) =>
      b === booking ? { ...b, parallelHours } : b,
    ),
  };
}

import { useCallback, useEffect, useRef, useState } from "react";
import {
  calendarSchedule,
  dateOf,
  type CalendarBlock,
} from "./calendarBookings";
import type { Booking, Plan } from "../../lib/resources";

type Props = {
  plan: Plan;
  setPlan: React.Dispatch<React.SetStateAction<Plan>>;
  from: string;
  to: string;
  standalone?: boolean;
};

function updateDates(
  booking: Booking,
  events: CalendarBlock[],
  daily: number,
  from: string,
  to: string,
): Booking {
  const schedule = calendarSchedule(
    events.filter((e) => booking.googleEventIds.includes(e.id)),
    daily,
    from,
    to,
  );
  const dates = Object.keys(schedule);
  return {
    ...booking,
    schedule,
    start: dates[0] || booking.start,
    end: dates.at(-1) || booking.end,
    hours: Object.values(schedule).reduce((total, h) => total + h, 0),
  };
}

export default function CalendarWork({
  plan,
  setPlan,
  from,
  to,
  standalone = false,
}: Props) {
  const [events, setEvents] = useState<CalendarBlock[]>([]),
    [picked, pick] = useState<string[]>([]);
  const [replace, R] = useState(""),
    [status, M] = useState(""),
    [busy, B] = useState(false);
  const [loaded, L] = useState(false);
  const version = useRef(0);
  const connected = plan.bookings.some((b) => b.googleEventIds?.length);
  const linked = new Set(plan.bookings.flatMap((b) => b.googleEventIds || []));
  const available = events.filter((e) => !linked.has(e.id));
  const manual = plan.bookings.filter(
    (b) =>
      b.kind === "work" &&
      !b.googleEventIds &&
      (b.client || b.name.split(" · ")[0]).toLowerCase() === "ikea",
  );
  const refresh = useCallback(async () => {
    if (standalone) return;
    const request = ++version.current;
    B(true);
    L(false);
    M("Reading IKEA events…");
    try {
      const list = new Map<string, CalendarBlock>();
      for (let year = +from.slice(0, 4); year <= +to.slice(0, 4); year++) {
        const res = await fetch("/api/resources/calendar?year=" + year, {
          credentials: "same-origin",
          cache: "no-store",
          headers: { "X-Floaters-Client": "web" },
        });
        if (!res.ok)
          throw new Error(
            res.status === 503
              ? "The Flux calendar reader needs to be configured."
              : res.status === 401
                ? "Sign in to Floaters to read your calendar."
                : "Calendar unavailable. Your saved dates are still in the plan.",
          );
        const body = await res.json();
        for (const e of body.events as CalendarBlock[])
          if (Object.keys(calendarSchedule([e], 1, from, to)).length)
            list.set(e.id, e);
      }
      if (version.current !== request) return;
      const next = [...list.values()].sort((a, b) =>
        dateOf(a.start).localeCompare(dateOf(b.start)),
      );
      setPlan((p) => ({
        ...p,
        bookings: p.bookings.map((b) =>
          b.googleEventIds ? updateDates(b, next, p.daily, from, to) : b,
        ),
      }));
      setEvents(next);
      pick((ids) => ids.filter((id) => list.has(id)));
      L(true);
      M(next.length + " IKEA events found.");
    } catch (err) {
      if (version.current === request)
        M(err.message || "Unable to refresh the calendar.");
    } finally {
      if (version.current === request) B(false);
    }
  }, [from, to, setPlan, standalone]);
  useEffect(() => {
    if (!connected || standalone) return;
    void refresh();
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 300000);
    return () => {
      version.current++;
      clearInterval(timer);
    };
  }, [refresh, connected, standalone]);
  function link() {
    const selected = available.filter((e) => picked.includes(e.id));
    if (!loaded || !selected.length) return;
    setPlan((p) => {
      const used = new Set(p.bookings.flatMap((b) => b.googleEventIds || []));
      const ids = selected.map((e) => e.id).filter((id) => !used.has(id));
      if (!ids.length) return p;
      const prior =
        replace &&
        p.bookings.find((b) => b.id === replace && !b.googleEventIds);
      const booking = updateDates(
        {
          ...(prior || {}),
          id: prior?.id || crypto.randomUUID(),
          client: "IKEA",
          job: prior?.job || "Google Calendar",
          name: prior?.name || "IKEA · Google Calendar",
          kind: "work",
          fixed: true,
          start: from,
          end: from,
          hours: 0,
          googleEventIds: ids,
        },
        events,
        p.daily,
        from,
        to,
      );
      const allocations = Object.fromEntries(
        Object.entries(p.allocations || {}).filter(
          ([key]) => !key.startsWith("local:" + booking.id + "|"),
        ),
      );
      return {
        ...p,
        allocations,
        bookings: [...p.bookings.filter((b) => b.id !== booking.id), booking],
      };
    });
    M("Linked IKEA dates. Calendar changes refresh while the planner is open.");
    pick([]);
    R("");
  }
  return (
    <details className="detail calendarwork">
      <summary>Flux Google Calendar</summary>
      {standalone ? (
        <p>
          The downloadable prototype supports manual fixed dates. Calendar
          access requires the hosted Floaters reader.
        </p>
      ) : (
        <>
          <button type="button" disabled={busy} onClick={refresh}>
            {busy
              ? "Reading calendar…"
              : loaded || connected
                ? "Refresh IKEA events"
                : "Find IKEA events"}
          </button>
          <p role="status">{status}</p>
          {available.length > 0 && loaded && (
            <>
              <fieldset>
                <legend>IKEA blocks to link</legend>
                {available.map((e) => (
                  <label key={e.id}>
                    <input
                      type="checkbox"
                      checked={picked.includes(e.id)}
                      onChange={(evt) =>
                        pick(
                          evt.target.checked
                            ? [...picked, e.id]
                            : picked.filter((id) => id !== e.id),
                        )
                      }
                    />
                    {e.title} ·{" "}
                    {e.start.date
                      ? e.start.date
                      : new Date(e.start.dateTime).toLocaleString("en-GB", {
                          timeZone: "Europe/London",
                        })}
                  </label>
                ))}
              </fieldset>
              {manual.length > 0 && (
                <label>
                  Place these hours against
                  <select value={replace} onChange={(e) => R(e.target.value)}>
                    <option value="">New IKEA booking</option>
                    {manual.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} · {b.start} – {b.end}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button disabled={!picked.length || busy} onClick={link}>
                {replace
                  ? "Replace booking dates with calendar dates"
                  : "Link selected dates"}
              </button>
            </>
          )}
        </>
      )}
    </details>
  );
}

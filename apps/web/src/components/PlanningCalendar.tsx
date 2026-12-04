import ClientWorkGrid from "./ClientWorkGrid";
import { useState, type Dispatch, type SetStateAction } from "react";
import { forecast, nextDay, type Plan } from "@/lib/resources";
const fmt = (n: number) =>
  n.toLocaleString("en-GB", { maximumFractionDigits: 1 });
const name = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(date).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
export default function PlanningCalendar({
  plan,
  today,
  onLeave,
  setPlan,
}: {
  plan: Plan;
  setPlan: Dispatch<SetStateAction<Plan>>;
  today: string;
  onLeave: (from: string, to: string, label: string) => void;
}) {
  const [view, setView] = useState<"month" | "year">("month");
  const [month, setMonth] = useState(today.slice(0, 7));
  const year = month.slice(0, 4);
  const horizon =
    plan.snapshot?.days.at(-1)?.date ??
    Number(today.slice(0, 4)) + 1 + "-12-31";
  const start = view === "month" ? month + "-01" : year + "-01-01";
  const end =
    view === "month"
      ? nextDay(
          new Date(Date.UTC(+year, Number(month.slice(5)), 1))
            .toISOString()
            .slice(0, 10),
          -1,
        )
      : year + "-12-31";
  const from = start < today ? today : start;
  const to = end > horizon ? horizon : end;
  const model = forecast(plan, from, to, 0);
  const { days, unscheduled } = model;
  const timeOff = [
    ...(plan.snapshot?.timeOff || []).map((t) => ({
      ...t,
      name: t.note || "Time off",
    })),
    ...plan.bookings.filter((b) => b.kind === "leave"),
  ];
  const months = Array.from(
    { length: 12 },
    (_, i) => year + "-" + String(i + 1).padStart(2, "0"),
  );
  const [selected, setSelected] = useState(today);
  const selectedDay =
    selected.slice(0, 7) === month && selected >= from ? selected : from;
  const friday = nextDay(
    selectedDay,
    (5 - new Date(selectedDay).getUTCDay() + 7) % 7,
  );
  const summary = (rows: typeof days) => ({
    booked: rows.reduce((n, d) => n + d.booked, 0),
    free: rows.reduce((n, d) => n + d.free, 0),
    excess: rows.reduce((n, d) => n + d.excess, 0),
  });
  const total = summary(days);
  return (
    <section className="rp-calendar">
      <div className="rp-calendar-head">
        <h2>Capacity plan</h2>
        <div className="rp-weekdays">
          {(["month", "year"] as const).map((v) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => setView(v)}
            >
              {v === "month" ? "Month" : "Year"}
            </button>
          ))}
        </div>
        {view === "month" ? (
          <label>
            Planning month
            <input
              type="month"
              min={today.slice(0, 7)}
              max={horizon.slice(0, 7)}
              value={month}
              onChange={(e) => {
                if (e.target.validity.valid && e.target.value)
                  setMonth(e.target.value);
              }}
            />
          </label>
        ) : (
          <label>
            Planning year
            <select
              value={year}
              onChange={(e) => setMonth(e.target.value + month.slice(4))}
            >
              {[...new Set([today.slice(0, 4), horizon.slice(0, 4)])].map(
                (y) => (
                  <option key={y}>{y}</option>
                ),
              )}
            </select>
          </label>
        )}
      </div>
      <p>
        {fmt(total.booked)} h booked · {fmt(total.free)} h available
        {total.excess > 0 ? " · " + fmt(total.excess) + " h over target" : ""}
        {unscheduled > 0 ? " · " + fmt(unscheduled) + " h unscheduled" : ""}.
        From {from} through {to}.
      </p>
      {view === "year" ? (
        <div className="rp-year">
          {months.map((m) => {
            const rows = days.filter((d) => d.date.startsWith(m));
            const s = summary(rows);
            return (
              <button
                disabled={!rows.length}
                key={m}
                onClick={() => {
                  setMonth(m);
                  setView("month");
                }}
              >
                <b>{name(m + "-01", { month: "long" })}</b>
                <span>
                  {rows.length
                    ? fmt(s.free) + " h available"
                    : "Outside forecast"}
                </span>
                {rows.length > 0 && (
                  <small>
                    {fmt(s.booked)} h booked
                    {s.excess > 0 ? " · " + fmt(s.excess) + " h over" : ""}
                  </small>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <>
          <ClientWorkGrid model={model} setPlan={setPlan} />
          <div className="rp-month">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <b key={d}>{d}</b>
            ))}
            {Array.from(
              { length: (new Date(start).getUTCDay() + 6) % 7 },
              (_, i) => (
                <i key={"pad" + i} />
              ),
            )}
            {Array.from({ length: Number(end.slice(-2)) }, (_, i) => {
              const date = nextDay(start, i);
              const d = days.find((x) => x.date === date);
              const off = timeOff.find((t) => t.start <= date && t.end >= date);
              return (
                <button
                  key={date}
                  disabled={!d}
                  aria-pressed={date === selectedDay}
                  onClick={() => setSelected(date)}
                >
                  <b>{i + 1}</b>
                  <span>
                    {off?.name ||
                      (d ? (d.capacity ? fmt(d.free) + "h free" : "Off") : "—")}
                  </span>
                  {d && d.excess > 0 && <small>{fmt(d.excess)}h over</small>}
                </button>
              );
            })}
          </div>
          <div className="rp-actions">
            <button
              onClick={() => onLeave(selectedDay, selectedDay, "Holiday")}
            >
              Add holiday from{" "}
              {name(selectedDay, { day: "numeric", month: "short" })}
            </button>
            <button
              onClick={() =>
                onLeave(friday, nextDay(friday, 3), "Long weekend")
              }
            >
              Plan Friday–Monday weekend
            </button>
          </div>
        </>
      )}
    </section>
  );
}

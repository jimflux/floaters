import { useEffect, useRef, useState } from "react";
import {
  forecast,
  nextDay,
  parseSnapshot,
  validDay,
  type Booking,
  type Plan,
} from "@/lib/resources";
import "./resources.css";
import { defaultHorizon } from "@/components/workplanner/dates";
import Studio from "@/components/workplanner/Studio";
import SharedPlan from "@/components/workplanner/SharedPlan";
import CalendarWork from "@/components/workplanner/CalendarWork";
import "@/components/workplanner/workplanner.css";
import BurnBarConnection from "@/components/BurnBarConnection";
import PlanningCalendar from "@/components/PlanningCalendar";

const storageKey = "floaters.resource-plan.v1";
const initial: Plan = { daily: 6, bookings: [], snapshot: null };
const fmt = (n: number) =>
  n.toLocaleString("en-GB", { maximumFractionDigits: 1 });
const labelDate = (d: string) =>
  new Date(d).toLocaleDateString("en-GB", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
const today = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/London",
}).format(new Date());
function loadPlan(): Plan {
  try {
    const p = JSON.parse(localStorage.getItem(storageKey) || "null");
    if (
      p &&
      p.daily > 0 &&
      p.daily <= 24 &&
      Array.isArray(p.bookings) &&
      p.bookings.every(
        (b: Booking) =>
          validRange(b.start, b.end) &&
          Number.isFinite(b.hours) &&
          b.hours >= 0,
      )
    ) {
      if (p.snapshot) parseSnapshot(p.snapshot);
      return p;
    }
  } catch {
    /* Storage can be disabled in private browsing. */
  }
  return initial;
}
function validRange(a: string, b: string) {
  return validDay(a) && validDay(b) && a <= b && b < nextDay(a, 366);
}
export default function Resources() {
  const [plan, setPlan] = useState(loadPlan);
  const [anchor, setAnchor] = useState(() => {
    const month = new URLSearchParams(window.location.search).get("month");
    const first = month + "-01";
    return month && validDay(first) && month >= today.slice(0, 7) && first <= defaultHorizon ? first : today;
  });
  const [start, setStart] = useState(nextDay(today));
  const [end, setEnd] = useState(nextDay(today, 28));
  const [hours, setHours] = useState("20");
  const [parallel, setParallel] = useState("0");
  const bookingForm = useRef<HTMLFormElement>(null);
  const [kind, setKind] = useState<Booking["kind"]>("work");
  const [message, setMessage] = useState("");
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(plan));
    } catch {
      setMessage(
        "Browser storage is unavailable. Changes will last for this session.",
      );
    }
  }, [plan]);
  const snapshot = plan.snapshot;
  const horizon = snapshot?.days.at(-1)?.date;
  const valid =
    plan.daily > 0 &&
    validRange(start, end) &&
    start > today &&
    (!horizon || end <= horizon) &&
    Number(hours) > 0 &&
    parallel !== "" &&
    Number(parallel) >= 0 &&
    Number(parallel) <= plan.daily;
  const { days, unscheduled } = valid
    ? forecast(plan, start, end, Number(parallel))
    : { days: [], unscheduled: 0 };
  const room = days.reduce((n, d) => n + d.free + d.parallel, 0);
  const excess = days.reduce((n, d) => n + d.excess, unscheduled);
  const fits = room + 1e-8 >= Number(hours) && excess < 1e-8;
  const weeks = new Map<
    string,
    { capacity: number; booked: number; room: number }
  >();
  for (const d of days) {
    const monday = nextDay(d.date, -((new Date(d.date).getUTCDay() + 6) % 7));
    const w = weeks.get(monday) || { capacity: 0, booked: 0, room: 0 };
    w.capacity += d.capacity;
    w.booked += d.booked;
    w.room += d.free + d.parallel;
    weeks.set(monday, w);
  }
  return (
    <main className="resources">
      <header>
        <a href="/">Floaters</a>
        <span>/</span>Resource planner
      </header>
      <BurnBarConnection plan={plan} setPlan={setPlan} />
      <SharedPlan plan={plan} setPlan={setPlan} onShowDate={date => setAnchor(date < today ? today : date)} />
      <div className="workplanner"><Studio plan={plan} setPlan={setPlan} anchor={anchor} setAnchor={setAnchor} /></div>
      <CalendarWork plan={plan} setPlan={setPlan} from={today} to={horizon || (Number(today.slice(0,4))+1)+"-12-31"}/>
      <PlanningCalendar
        setPlan={setPlan}
        plan={plan}
        today={today}
        onLeave={(from, to, label) => {
          setKind("leave");
          const form = bookingForm.current;
          if (!form) return;
          for (const [field, value] of Object.entries({
            name: label,
            start: from,
            end: to,
          })) {
            (form.elements.namedItem(field) as HTMLInputElement).value = value;
          }
          (form.elements.namedItem("name") as HTMLInputElement).focus();
        }}
      />
      <div className="rp-grid">
        <section>
          <h2>Can I take this on?</h2>
          <div className="rp-fields">
            <label>
              Start date
              <input
                type="date"
                value={start}
                min={nextDay(today)}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
            <label>
              Deadline
              <input
                type="date"
                value={end}
                min={start}
                max={horizon}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
            <label>
              Estimated hours
              <input
                type="number"
                min="0.1"
                step="any"
                value={hours}
                onChange={(e) => setHours(e.target.value)}
              />
            </label>
            <label>
              Parallel hours per day
              <input
                type="number"
                min="0"
                max={plan.daily}
                step="any"
                value={parallel}
                onChange={(e) => setParallel(e.target.value)}
              />
            </label>
          </div>
          <p>
            Parallel hours are proposal hours you can do alongside booked work
            on the same day. Set this to zero for focused work.
          </p>
          <div
            className={"rp-verdict " + (valid && fits ? "fits" : "")}
            role="status"
          >
            <strong>
              {!valid
                ? "Check the proposal"
                : fits
                  ? "This work fits"
                  : excess > 0
                    ? "Existing work needs rescheduling"
                    : "More time needed"}
            </strong>
            <div>
              {!valid
                ? "Choose future dates within one year and the forecast, a positive estimate and a valid overlap allowance."
                : excess > 0
                  ? fmt(excess) +
                    " h of existing work exceeds the daily target or has no working day."
                  : fits
                    ? fmt(room - Number(hours)) + " h left after this proposal."
                    : fmt(Number(hours) - room) +
                      " h short by " +
                      labelDate(end) +
                      "."}
            </div>
          </div>
          {valid && (
            <>
              <h2>Weekly capacity</h2>
              <p>
                The proposal can move between available days in this window.
                Room includes the overlap you allowed.
              </p>
              <table>
                <thead>
                  <tr>
                    {["Week of", "Target", "Booked", "Room"].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from(weeks, ([w, v]) => (
                    <tr key={w}>
                      <td>{labelDate(w)}</td>
                      <td>{fmt(v.capacity)} h</td>
                      <td>{fmt(v.booked)} h</td>
                      <td>{fmt(v.room)} h</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </section>
        <aside>
          <section>
            <h2>Working pattern</h2>
            <label>
              Target hours per working day
              <input
                type="number"
                min=".1"
                max="24"
                step="any"
                value={plan.daily || ""}
                onChange={(e) =>
                  setPlan({
                    ...plan,
                    daily: Math.min(24, Math.max(0, Number(e.target.value))),
                  })
                }
              />
            </label>
            {!snapshot && (
              <fieldset>
                <legend>Working days</legend>
                <div className="rp-weekdays">
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                    (day, i) => {
                      const selected = plan.weekdays ?? [1, 2, 3, 4, 5];
                      return (
                        <button
                          key={day}
                          type="button"
                          aria-pressed={selected.includes(i)}
                          onClick={() =>
                            setPlan({
                              ...plan,
                              weekdays: selected.includes(i)
                                ? selected.filter((x) => x !== i)
                                : [...selected, i],
                            })
                          }
                        >
                          {day}
                        </button>
                      );
                    },
                  )}
                </div>
              </fieldset>
            )}
            <p>
              {snapshot
                ? "Working days, holidays and booked hours from BurnBar, as of " +
                  snapshot.asOf +
                  ". Coverage ends " +
                  horizon +
                  "."
                : "Add time off below or connect your BurnBar schedule."}
            </p>
            {snapshot?.unpaced > 0 && (
              <p>
                {snapshot.unpaced} undated BurnBar budgets need a separate work
                estimate.
              </p>
            )}
          </section>
          <section>
            <h2>Work and time off</h2>
            <p>
              Add estimates outside your BurnBar budgets. Work spreads evenly
              over its available days. This plan is saved in this browser.
            </p>
            <form
              ref={bookingForm}
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const data = new FormData(form);
                const a = String(data.get("start")),
                  b = String(data.get("end")),
                  name = String(data.get("name")).trim();
                if (!name || !validRange(a, b)) {
                  setMessage(
                    "Enter a name and a date range of up to one year.",
                  );
                  return;
                }
                const item = {
                  id: crypto.randomUUID(),
                  name,
                  start: a,
                  end: b,
                  hours:
                    Number(data.get("hours")) *
                    (data.get("work-unit") === "days" ? plan.daily : 1),
                  kind,
                };
                setPlan((p) => ({ ...p, bookings: [...p.bookings, item] }));
                form.reset();
                setKind("work");
                setMessage("");
              }}
            >
              <label>
                Type
                <select
                  value={kind}
                  onChange={(e) => setKind(e.target.value as Booking["kind"])}
                >
                  <option value="work">Estimated work</option>
                  <option value="leave">Holiday or time off</option>
                </select>
              </label>
              <label>
                Name
                <input name="name" required maxLength={100} />
              </label>
              <div className="rp-fields">
                <label>
                  From
                  <input
                    type="date"
                    name="start"
                    defaultValue={start}
                    required
                  />
                </label>
                <label>
                  Through
                  <input type="date" name="end" defaultValue={end} required />
                </label>
              </div>
              {kind === "work" && (
                <>
                  <label>
                    Work estimate
                    <input
                      name="hours"
                      type="number"
                      min=".1"
                      step="any"
                      required
                    />
                  </label>
                  <label>
                    Estimate unit
                    <select name="work-unit">
                      <option value="hours">Hours</option>
                      <option value="days">Days ({plan.daily}h)</option>
                    </select>
                  </label>
                </>
              )}
              <button className="rp-add">Add to forecast</button>
            </form>
            {plan.bookings.map((b) => (
              <div className="rp-item" key={b.id}>
                <div>
                  <b>{b.name}</b>
                  <small>
                    {labelDate(b.start)} – {labelDate(b.end)} ·{" "}
                    {b.kind === "leave" ? "Time off" : fmt(b.hours) + " h"}
                  </small>
                </div>
                <button
                  aria-label={"Remove " + b.name}
                  onClick={() =>
                    setPlan((p) => ({
                      ...p,
                      bookings: p.bookings.filter((i) => i.id !== b.id),
                    }))
                  }
                >
                  Remove
                </button>
              </div>
            ))}
          </section>
        </aside>
      </div>
      <p role="status">{message}</p>
    </main>
  );
}

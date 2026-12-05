import React, { useState } from "react";
import { forecast, nextDay, weekKey } from "../../lib/resources";
import { today, defaultHorizon } from "./dates";
import { ClientMonth, ClientMark, websiteHost } from "./Clients";
import MonthGrid from "./MonthGrid";
import BlockEditor from "./BlockEditor";
import { identity } from "./allocations";
import logos from "./logos.json";
const scales = ["Week", "Month", "Quarter", "Tertial", "Half", "Year"];
const spans = [0, 1, 3, 4, 6, 12];
const logoClients = Object.keys(logos);
const newClient = "__create_client__";
const palette = ["#ad96e6", "#efd35e", "#80cdb6", "#f6a48e"];
const fmt = (n) => Number(n.toFixed(1));
const pretty = (d, opts) =>
  new Date(d).toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" });
const short = (d) => pretty(d, { day: "numeric", month: "short" });
const iso = (d) => d.toISOString().slice(0, 10);

function period(anchor, index, offset = 0) {
  const t = new Date(anchor);
  if (index === 0) {
    const first = nextDay(anchor, -((t.getUTCDay() + 6) % 7) + offset * 7);
    return [first, nextDay(first, 6)];
  }
  const span = spans[index],
    month = Math.floor(t.getUTCMonth() / span) * span + offset * span;
  return [
    iso(new Date(Date.UTC(t.getUTCFullYear(), month, 1))),
    iso(new Date(Date.UTC(t.getUTCFullYear(), month + span, 0))),
  ];
}
function makeDraft(from, endOf, client) {
  return {
    mode: "flexible",
    chosen: null,
    hoursPerDate: null,
    client,
    clientName: "",
    website: "",
    title: "",
    from,
    to: nextDay(from, 20) > endOf ? endOf : nextDay(from, 20),
    amount: 2,
    unit: "days",
    parallel: 0,
  };
}
export default function Studio({ plan, setPlan, anchor, setAnchor: A }) {
  const [scale, S] = useState(1),
    [draft, D] = useState(null),
    [inspect, I] = useState(""),
    [message, M] = useState("");
  const [editor, E] = useState(null),
    [undo, U] = useState(null);
  const sheetRef=React.useRef(null), composerRef=React.useRef(null);
  const editingDraft=!!draft;
  React.useEffect(()=>{
    if(editingDraft && window.matchMedia('(max-width: 680px)').matches)
      composerRef.current?.scrollIntoView({block:'start'});
  },[editingDraft]);
  const bookings = new Map(plan.bookings.map((b) => ["local:" + b.id, b]));
  const clients = [
    ...new Set([
      ...(plan.snapshot?.clients || []).map((c) => c.name),
      ...plan.bookings
        .filter((b) => b.kind === "work")
        .map((b) => identity(b, b.name).client),
    ]),
  ];
  const endOf = plan.snapshot?.days.at(-1)?.date || defaultHorizon;
  const emptyDraft = (from) =>
    makeDraft(
      from,
      endOf,
      clients.includes("IKEA") ? "IKEA" : clients[0] || newClient,
    );
  const typed =
    draft?.client === newClient ? draft.clientName.trim() : draft?.client;
  const draftClient =
    clients.find((c) => c.toLowerCase() === typed?.toLowerCase()) || typed;
  const [first, last] = period(anchor, scale);
  const { days, rows } = forecast(plan, first, last, 0);
  const active = days.filter((d) => d.date >= today && d.date <= endOf);
  const byDate = new Map(active.map((d) => [d.date, d]));
  const groups = [];
  for (const d of days) {
    const k =
      scale <= 1
        ? d.date
        : scale <= 3
          ? nextDay(d.date, -((new Date(d.date).getUTCDay() + 6) % 7))
          : d.date.slice(0, 7);
    if (groups.at(-1)?.key !== k) groups.push({ key: k, dates: [] });
    groups.at(-1).dates.push(d.date);
  }
  const valid =
    draft &&
    draftClient &&
    (!draft.website.trim() || websiteHost(draft.website)) &&
    draft.title.trim() &&
    draft.from >= today &&
    draft.to <= endOf &&
    draft.to >= draft.from &&
    (draft.mode === "fixed" ||
      (draft.amount > 0 &&
        draft.parallel >= 0 &&
        draft.parallel <= plan.daily));
  const fixed = draft?.mode === "fixed";
  const flexibleNeed = draft
    ? Number(draft.amount) * (draft.unit === "days" ? plan.daily : 1)
    : 0;
  const preview = {};
  const testDays =
    draft && draft.from >= today && draft.to <= endOf && draft.to >= draft.from
      ? forecast(plan, draft.from, draft.to, 0).days
      : [];
  const hoursPerDate = Number(draft?.hoursPerDate ?? plan.daily);
  const selectedDates = fixed
    ? testDays
        .filter((d) =>
          draft.chosen ? draft.chosen.includes(d.date) : d.capacity > 0,
        )
        .map((d) => d.date)
    : [];
  const need = fixed ? hoursPerDate * selectedDates.length : flexibleNeed;
  let left = need;
  if (fixed) {
    for (const date of selectedDates)
      preview[date] = { h: hoursPerDate, focus: hoursPerDate, parallel: 0 };
    left = 0;
  } else
    for (const d of testDays) {
      if (left <= 0) break;
      if (!d.capacity || d.excess > 0) continue;
      const focus = Math.min(left, d.free),
        usedOverlap = d.simultaneous;
      const parallel = Math.min(
        left - focus,
        Math.max(0, Number(draft.parallel) || 0),
        Math.max(0, d.booked - usedOverlap),
      );
      if (focus + parallel > 0)
        preview[d.date] = { h: focus + parallel, focus, parallel };
      left -= focus + parallel;
    }
  const sum = (dates, fn) => dates.reduce((n, d) => n + fn(d), 0);
  const capacity = sum(active, (d) => d.capacity),
    booked = sum(active, (d) => d.booked);
  const excess = testDays.reduce((n, d) => n + d.excess, 0);
  const previewBooking =
    fixed && selectedDates.length && hoursPerDate > 0 && hoursPerDate <= 24
      ? {
          id: "draft-preview",
          name: draft.title || "Draft",
          client: draftClient,
          kind: "work",
          fixed: true,
          hours: need,
          start: selectedDates[0],
          end: selectedDates.at(-1),
          schedule: Object.fromEntries(
            selectedDates.map((d) => [d, hoursPerDate]),
          ),
        }
      : null;
  const simulated = previewBooking
    ? { ...plan, bookings: [...plan.bookings, previewBooking] }
    : null;
  const projected = simulated
    ? forecast(simulated, draft.from, draft.to, 0).days
    : [];
  const projectedByDay = new Map(projected.map((d) => [d.date, d]));
  const overDays = projected.filter((d) => preview[d.date] && d.excess > 0.001);
  const overHours = overDays.reduce((n, d) => n + d.excess, 0);
  const visibleProjection = simulated
    ? new Map(
        forecast(simulated, first, last, 0).days.map((d) => [d.date, d.booked]),
      )
    : null;
  const usedAfter = (d) =>
    visibleProjection?.get(d.date) ?? d.booked + (preview[d.date]?.focus || 0);
  const fits =
    valid &&
    (fixed
      ? selectedDates.length > 0 && hoursPerDate > 0 && hoursPerDate <= 24
      : left < 0.001 && excess < 0.001);
  function toggleDate(date) {
    const chosen = new Set(selectedDates);
    if (chosen.has(date)) chosen.delete(date);
    else chosen.add(date);
    D({ ...draft, chosen: [...chosen] });
  }

  const update = (key, value) => {
    D({
      ...draft,
      ...(key === "client" ? { website: "" } : {}),
      ...(["from", "to"].includes(key) ? { chosen: null } : {}),
      [key]: value,
    });
    M("");
    if (key === "from" && value >= today && value <= endOf) A(value);
  };
  function add() {
    if (!fits) return;
    const job = draft.title.trim(),
      dates = Object.keys(preview);
    const booking = {
      id: crypto.randomUUID(),
      client: draftClient,
      job,
      name: draftClient + " · " + job,
      start: dates[0],
      end: dates.at(-1),
      kind: "work",
      hours: need,
      fixed,
      schedule: Object.fromEntries(dates.map((d) => [d, preview[d].h])),
      parallelHours: Object.fromEntries(
        dates.map((d) => [d, preview[d].parallel]),
      ),
    };
    setPlan((p) => ({
      ...p,
      clientProfiles:
        draft.client === newClient && draft.website.trim()
          ? {
              ...p.clientProfiles,
              [draftClient.toLowerCase()]: {
                ...p.clientProfiles?.[draftClient.toLowerCase()],
                website: websiteHost(draft.website),
              },
            }
          : p.clientProfiles,
      bookings: [...p.bookings, booking],
    }));
    M(job + " booked · " + fmt(need) + "h");
    D(null);
  }
  function select(g) {
    const d = g.dates.find((x) => byDate.has(x));
    if (!d) return;
    I(d);
    if (scale > 1) {
      A(d);
      S(scale >= 4 ? 1 : 0);
    } else if (draft && fixed && d >= draft.from && d <= draft.to) {
      toggleDate(d);
    } else if (draft && !fixed) {
      D({ ...draft, from: d, to: d > draft.to ? d : draft.to });
    }
  }
  const displayedDays = scale === 1 ? days : active;
  const displayRows = scale === 1 ? rows.map(row => {
    const booking = bookings.get(row.id);
    if (!booking?.schedule || first >= today) return row;
    const dailyHours = {...row.dailyHours};
    for (const {date} of days) {
      if (date >= today || dailyHours[date] !== undefined) continue;
      const edited = plan.allocations?.[row.id + "|" + weekKey(date)];
      dailyHours[date] = edited ? edited.pins[date] || 0 : booking.schedule[date] || 0;
    }
    return {...row, dailyHours};
  }) : rows;
  const bookedRows = displayRows.filter(row => displayedDays.some(d => row.dailyHours[d.date] > 0.001));
  const lanes = new Map();
  for (const r of bookedRows) {
    const { client, job } = identity(bookings.get(r.id), r.name);
    const key = client.toLowerCase();
    const lane = lanes.get(key) || {
      client,
      entries: [],
      jobs: new Set(),
      hours: {},
    };
    lane.entries.push(r);
    if (job) lane.jobs.add(job);
    for (const d of displayedDays)
      lane.hours[d.date] =
        (lane.hours[d.date] || 0) + (r.dailyHours[d.date] || 0);
    lanes.set(key, lane);
  }
  function edit(lane, dates, destination = "") {
    E({
      client: lane.client,
      entries: lane.entries,
      dates: dates.filter((d) => lane.hours[d] > 0),
      destination,
    });
  }
  const dateTitle =
    scale === 0
      ? short(first) + " – " + short(last)
      : scale === 1
        ? pretty(first, { month: "long", year: "numeric" })
        : scale === 5
          ? first.slice(0, 4)
          : pretty(first, { month: "short" }) +
            " – " +
            pretty(last, { month: "short", year: "numeric" });
  const tpl =
    "minmax(125px,1.6fr) repeat(" +
    groups.length +
    ",minmax(" +
    (scale === 1 ? "21" : scale === 0 ? "65" : "41") +
    "px,1fr))";
  const axis = (g) =>
    scale === 0
      ? pretty(g.dates[0], { weekday: "short", day: "numeric" })
      : scale === 1
        ? +g.dates[0].slice(-2)
        : scale >= 4
          ? pretty(g.dates[0], { month: "short" })
          : short(g.dates[0]);
  const bar = (g, h, col, ghost = false, lane = null) => {
    const cap = sum(g.dates, (d) => byDate.get(d)?.capacity || 0);
    const editable = lane && h > 0 && !draft;
    return (
      <button
        draggable={!!(editable && g.dates.length === 1)}
        onDragStart={(e) =>
          e.dataTransfer.setData(
            "text/plain",
            JSON.stringify({ client: lane.client, day: g.dates[0] }),
          )
        }
        onDragOver={(e) => {
          if (lane && !draft && g.dates.length === 1 && cap) e.preventDefault();
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (!lane || draft || g.dates.length !== 1 || !cap) return;
          let value;
          try {
            value = JSON.parse(e.dataTransfer.getData("text/plain"));
          } catch {
            return;
          }
          if (
            value?.client === lane.client &&
            lane.hours[value.day] > 0 &&
            value.day !== g.dates[0]
          )
            edit(lane, [value.day], g.dates[0]);
        }}
        aria-label={
          (lane ? lane.client + " · " : "") +
          short(g.dates[0]) +
          " · " +
          fmt(h) +
          " hours" +
          (editable ? " · edit block" : "")
        }
        disabled={!g.dates.some((x) => byDate.has(x))}
        onClick={() => (editable ? edit(lane, g.dates) : select(g))}
        title={short(g.dates[0]) + " · " + fmt(h) + " hours"}
        className={"slot " + (cap ? "" : "off")}
      >
        <i
          className={ghost ? "striped" : ""}
          style={{
            backgroundColor: col,
            width: h
              ? Math.max(12, Math.min(100, cap ? (h / cap) * 100 : 100)) + "%"
              : "0%",
          }}
        />
        {h > 0.001 && <span>{fmt(h)}</span>}
      </button>
    );
  };
  return (
    <div className="board">
      <div className="boardhead">
        <div>
          <small>WORK PLANNER</small>
          <h1>Work timeline</h1>
        </div>
        <button
          className="primary"
          onClick={() => {
            if(draft && window.matchMedia('(max-width: 680px)').matches) composerRef.current?.scrollIntoView({block:'start'});
            D(draft || emptyDraft(anchor < today ? today : anchor));
            M("");
          }}
        >
          ＋ Add work
        </button>
      </div>
      <div className="toolbar">
        <div className="scales">
          {scales.map((s, i) => (
            <button key={s} aria-pressed={scale === i} onClick={() => S(i)}>
              {s}
            </button>
          ))}
        </div>
        <div className="paging">
          <button
            aria-label="Previous period"
            disabled={first <= today}
            onClick={() => A(period(anchor, scale, -1)[0])}
          >
            ‹
          </button>
          <b>{dateTitle}</b>
          <button
            aria-label="Next period"
            disabled={last >= endOf}
            onClick={() => A(period(anchor, scale, 1)[0])}
          >
            ›
          </button>
        </div>
      </div>
      {scale === 1 ? <MonthGrid key={first} days={days} lanes={lanes}
        colorFor={name => palette[logoClients.indexOf(name)] || palette[3]} endOf={endOf}
        draft={draft} draftClient={draftClient} preview={preview} select={select} edit={edit}
        add={date => D(emptyDraft(date))} sheetRef={sheetRef} /> :
      <div className="sheet" ref={sheetRef} style={{"--timeline-columns":groups.length}} role="region" aria-label="Work timeline by client and date" tabIndex={0}>
        <div className="axis line" style={{ gridTemplateColumns: tpl }}>
          <b>Client / hours</b>
          {groups.map((g) => (
            <span key={g.key}>{axis(g)}</span>
          ))}
        </div>
        {active.some(d => d.timeOff.length > 0) && (
          <div className="line timeofflane" style={{ gridTemplateColumns: tpl }}>
            <div className="clientname"><b>Time off</b></div>
            {groups.map(g => {
              const off = g.dates.map(date => byDate.get(date)).filter(d => d?.timeOff.length);
              if (!off.length) return <span key={g.key} />;
              const names = [...new Set(off.flatMap(d => d.timeOff))].join(", ");
              const clashes = sum(off, d => d.booked);
              const label = off.length === 1 ? names : off.length + " days off";
              const detail = off.map(d => short(d.date) + " · " + d.timeOff.join(", ")).join("; ");
              return <span className="holiday" key={g.key} title={detail} aria-label={detail + (clashes ? " · " + fmt(clashes) + "h booked" : "")}>
                <span>{label}</span>{clashes > 0 && <small>{fmt(clashes)}h booked</small>}
              </span>;
            })}
          </div>
        )}
        {[...lanes.values()].map((lane) => (
          <div
            className="line clientlane"
            data-client={lane.client}
            style={{ gridTemplateColumns: tpl }}
            key={lane.client}
          >
            <div className="clientname">
              <ClientMark
                name={lane.client}
                website={
                  plan.clientProfiles?.[lane.client.toLowerCase()]?.website
                }
              />
              <small>
                {fmt(sum(active, (d) => lane.hours[d.date] || 0))}h scheduled
              </small>
              {lane.jobs.size > 0 && (
                <small className="jobnames">{[...lane.jobs].join(" · ")}</small>
              )}
            </div>
            {groups.map((g) => (
              <React.Fragment key={g.key}>
                {bar(
                  g,
                  sum(g.dates, (d) => lane.hours[d] || 0),
                  palette[logoClients.indexOf(lane.client)] || palette[3],
                  false,
                  lane,
                )}
              </React.Fragment>
            ))}
          </div>
        ))}
        {draft && (
          <div className="line previewrow" style={{ gridTemplateColumns: tpl }}>
            <div className="clientname">
              <b>{draft.title || "New job"}</b>
              <small>{draftClient || "New client"} · provisional</small>
            </div>
            {groups.map((g) => (
              <React.Fragment key={g.key}>
                {bar(
                  g,
                  sum(g.dates, (d) => preview[d]?.h || 0),
                  "#ffae79",
                  true,
                )}
              </React.Fragment>
            ))}
          </div>
        )}
        <div className="line balance" style={{ gridTemplateColumns: tpl }}>
          <b>Room after work</b>
          {groups.map((g) => {
            const v = sum(g.dates, (d) =>
              byDate.has(d)
                ? byDate.get(d).capacity - usedAfter(byDate.get(d))
                : 0,
            );
            return (
              <span
                key={g.key}
                className={v < 0 ? "overcapacity" : ""}
                title={fmt(v) + "h remaining"}
              >
                {g.dates.some((d) => byDate.has(d)) ? fmt(v) : "—"}
              </span>
            );
          })}
        </div>
      </div>}
      <div className="summary">
        <span>
          <i className="bookkey" /> {fmt(booked)}h booked
        </span>
        <span>{fmt(capacity)}h target</span>
        {draft && (
          <span>
            <i className="draftkey" /> {fmt(need - left)}h pencilled in
          </span>
        )}
        <strong>{fmt(capacity - sum(active, usedAfter))}h remaining</strong>
      </div>
      {scale !== 1 && inspect && !draft && byDate.has(inspect) && (
        <div className="daynote">
          <b>{short(inspect)}</b>{" "}
          {bookedRows
            .filter((r) => r.dailyHours[inspect] > 0)
            .map((r) => r.name + " " + fmt(r.dailyHours[inspect]) + "h")
            .join(" · ") || "No work booked"}{" "}
          <button onClick={() => D(emptyDraft(inspect))}>
            Try work here →
          </button>
        </div>
      )}
      <ClientMonth
        min={today.slice(0, 7)}
        max={endOf.slice(0, 7)}
        month={anchor.slice(0, 7)}
        onMonth={(m) => A(m + "-01")}
        plan={plan}
        setPlan={setPlan}
        clients={clients}
      />
      {draft ? (
        <section className="composer" ref={composerRef}>
          <header>
            <div>
              <small>PROVISIONAL WORK</small>
              <h2>{draft.title || "Build a work block"}</h2>
            </div>
            <button onClick={() => D(null)}>Discard draft</button>
          </header>
          <div className="scales placement" aria-label="Scheduling method">
            <button
              aria-pressed={!fixed}
              onClick={() => update("mode", "flexible")}
            >
              Find free time
            </button>
            <button
              aria-pressed={fixed}
              onClick={() => update("mode", "fixed")}
            >
              Fixed dates
            </button>
          </div>
          <div className="fields">
            <label>
              Client
              <select
                aria-label="Client"
                value={draft.client}
                onChange={(e) => update("client", e.target.value)}
              >
                {clients.map((x) => (
                  <option key={x}>{x}</option>
                ))}
                <option value={newClient}>＋ Create client…</option>
              </select>
            </label>
            {draft.client === newClient && (
              <>
                <label>
                  Client name
                  <input
                    placeholder="e.g. Brink"
                    value={draft.clientName}
                    onChange={(e) => update("clientName", e.target.value)}
                  />
                </label>
                <label>
                  Website for logo
                  <input
                    placeholder="company.com (optional)"
                    value={draft.website}
                    onChange={(e) => update("website", e.target.value)}
                  />
                </label>
              </>
            )}
            <label>
              Job name
              <input
                placeholder="e.g. Discovery sprint"
                value={draft.title}
                onChange={(e) => update("title", e.target.value)}
              />
            </label>
            {fixed ? (
              <label>
                Hours per date
                <input
                  type="number"
                  min=".01"
                  max="24"
                  step="any"
                  value={draft.hoursPerDate ?? plan.daily}
                  onChange={(e) => update("hoursPerDate", e.target.value)}
                />
              </label>
            ) : (
              <>
                <label>
                  Effort
                  <input
                    type="number"
                    min=".25"
                    step=".25"
                    value={draft.amount}
                    onChange={(e) => update("amount", e.target.value)}
                  />
                </label>
                <label>
                  Unit
                  <select
                    value={draft.unit}
                    onChange={(e) => update("unit", e.target.value)}
                  >
                    <option>days</option>
                    <option>hours</option>
                  </select>
                </label>
              </>
            )}
            <label>
              Start
              <input
                type="date"
                min={today}
                max={endOf}
                value={draft.from}
                onChange={(e) => update("from", e.target.value)}
              />
            </label>
            <label>
              {fixed ? "End" : "Deadline"}
              <input
                type="date"
                min={draft.from}
                max={endOf}
                value={draft.to}
                onChange={(e) => update("to", e.target.value)}
              />
            </label>
            {!fixed && (
              <label>
                Overlap allowed (h/day)
                <input
                  type="number"
                  min="0"
                  max={plan.daily}
                  step=".5"
                  value={draft.parallel}
                  onChange={(e) => update("parallel", Number(e.target.value))}
                />
              </label>
            )}
          </div>
          {fixed && (
            <div className="datechoices" aria-label="Dates to reserve">
              {testDays.map((d) => {
                const isOver = projectedByDay.get(d.date)?.excess || 0;
                return (
                  <button
                    key={d.date}
                    type="button"
                    aria-pressed={selectedDates.includes(d.date)}
                    onClick={() => toggleDate(d.date)}
                  >
                    <b>
                      {pretty(d.date, {
                        weekday: "short",
                        month: "short",
                        day: "numeric",
                      })}
                    </b>
                    <small>
                      {d.timeOff.length > 0 && <>{d.timeOff.join(", ")} · </>}
                      {isOver > 0
                        ? fmt(isOver) + "h over"
                        : d.capacity
                          ? fmt(d.free) + "h free before booking"
                          : "Day off"}
                    </small>
                  </button>
                );
              })}
            </div>
          )}
          <button type="button" className="mobile-preview" onClick={()=>{sheetRef.current?.focus({preventScroll:true});sheetRef.current?.scrollIntoView({block:"center"});}}>View on timeline ↑</button>
          <div className="verdict">
            <div>
              <b>
                {fixed
                  ? selectedDates.length +
                    " dates · " +
                    fmt(need) +
                    "h reserved in preview"
                  : left > 0.001
                    ? fmt(left) + "h still need a slot"
                    : excess > 0.001
                      ? "Existing work is over target"
                      : need > 0
                        ? "Fits in this window"
                        : "Enter an estimate"}
              </b>
              {fixed ? (
                <small>
                  {overDays.length
                    ? fmt(overHours) +
                      "h over target across " +
                      overDays.length +
                      " selected " +
                      (overDays.length === 1 ? "date" : "dates") +
                      ". Existing work stays in place."
                    : "These dates will be reserved on the timeline."}
                </small>
              ) : (
                <small>
                  {Object.keys(preview).length} days used ·{" "}
                  {fmt(sum(Object.values(preview), (x) => x.parallel))}h
                  alongside other work. Click a day to try a different start.
                </small>
              )}
            </div>
            <button className="primary" disabled={!fits} onClick={add}>
              {fixed ? "Reserve these dates" : "Book this work →"}
            </button>
          </div>
        </section>
      ) : (
        <button
          className="empty"
          onClick={() =>
            D(
              emptyDraft(
                byDate.has(inspect) ? inspect : anchor < today ? today : anchor,
              ),
            )
          }
        >
          ＋ Try a work block on this timeline
        </button>
      )}
      {!draft && (
        <p className="timelinehint">
          Select a coloured block to move or split its hours. In Week and Month,
          you can also drag it to another day on the same row.
        </p>
      )}
      <p role="status">
        {message}{" "}
        {undo?.after === plan && (
          <button
            onClick={() => {
              setPlan(undo.before);
              U(null);
              M("Edit undone");
            }}
          >
            Undo edit
          </button>
        )}
      </p>
      {editor && (
        <BlockEditor
          {...editor}
          plan={plan}
          endOf={endOf}
          close={() => E(null)}
          save={(next, note) => {
            U({ before: plan, after: next });
            setPlan(next);
            E(null);
            M(note);
          }}
        />
      )}
    </div>
  );
}

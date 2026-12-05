import React, { useEffect, useRef, useState } from "react";
import { nextDay } from "../../lib/resources";
import { today } from "./dates";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const fullDate = new Intl.DateTimeFormat("en-GB", {
  weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});
const hours = value => Number(value.toFixed(1)) + "h";

function DayDetails({ date, entries, day, editable, close, edit, add }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return (
    <dialog className="blockeditor month-details" ref={ref} aria-labelledby="month-detail-title" onCancel={close}>
      <header>
        <h2 id="month-detail-title">{fullDate.format(new Date(date))}</h2>
        <button aria-label="Close day" onClick={close}>×</button>
      </header>
      {entries.map(entry => (
        <div className="month-detail-line" key={entry.key}>
          <span className="month-swatch" style={{background: entry.color}} />
          <span>{entry.text}
            {entry.lane?.entries.filter(row => row.dailyHours[date] > 0 && row.name !== entry.lane.client).map(row =>
              <small className="month-job" key={row.id}>{row.name} · {hours(row.dailyHours[date])}</small>)}
          </span>
          {entry.lane && editable && <button onClick={() => edit(entry.lane)}>Edit block</button>}
        </div>
      ))}
      {!entries.length && <p>No work booked.</p>}
      {editable && <footer>
        <span>{day.excess > 0 ? hours(day.excess) + " over capacity" : hours(day.free) + " free"}</span>
        <button className="primary" onClick={add}>Add work</button>
      </footer>}
    </dialog>
  );
}

export default function MonthGrid({ days, lanes, colorFor, endOf, draft, draftClient, preview, select, edit, add, sheetRef }) {
  const [selected, setSelected] = useState("");
  const first = days[0].date;
  const last = days.at(-1).date;
  const leading = (new Date(first).getUTCDay() + 6) % 7;
  const slots = Math.ceil((leading + days.length) / 7) * 7;
  const entriesByDate = new Map();
  for (const day of days) {
    const entries = day.timeOff.map(name => ({key: "leave:" + name, text: name, color: "#e9ddc7"}));
    for (const lane of lanes.values()) {
      const amount = lane.hours[day.date];
      if (amount > 0.001) entries.push({
        key: "client:" + lane.client, text: lane.client + " · " + hours(amount), color: colorFor(lane.client), lane,
      });
    }
    if (draft && preview[day.date]?.h) entries.push({
      key: "draft", text: (draftClient || draft.title || "Draft") + " · " + hours(preview[day.date].h) + " draft",
      color: "#ffd7aa", draft: true,
    });
    entriesByDate.set(day.date, entries);
  }
  const selectedDay = days.find(day => day.date === selected);
  return <>
    <div className="month-grid" ref={sheetRef} tabIndex={-1} role="region" aria-label="Monthly work calendar">
      {weekdays.map(label => <span className="month-weekday" key={label}>{label}</span>)}
      {Array.from({length: slots}, (_, index) => {
        const date = nextDay(first, index - leading);
        const num = Number(date.slice(-2));
        if (date < first || date > last) return <span className="month-padding" key={date} aria-hidden="true">{num}</span>;
        const entries = entriesByDate.get(date);
        const day = days[index - leading];
        const editable = date >= today && date <= endOf;
        return (
          <button key={date} type="button" className="month-cell" data-date={date}
            data-off={!day.capacity} aria-current={date === today ? "date" : undefined}
            aria-label={[fullDate.format(new Date(date)), ...entries.map(e => e.text)].join(", ")}
            onClick={() => { if (draft && editable) select({dates: [date]}); else setSelected(date); }}>
            <span className="month-number">{num}</span>
            {entries.slice(0, 3).map(entry => <span className={"month-chip" + (entry.draft ? " proposed" : "")}
              style={{backgroundColor: entry.color}} key={entry.key}>{entry.text}</span>)}
            {entries.length > 3 && <span className="month-more">+{entries.length - 3}</span>}
          </button>
        );
      })}
    </div>
    {selectedDay && <DayDetails date={selected} day={selectedDay} entries={entriesByDate.get(selected)}
      editable={!draft && selected >= today && selected <= endOf} close={() => setSelected("")}
      edit={lane => { setSelected(""); edit(lane, [selected]); }}
      add={() => { setSelected(""); add(selected); }} />}
  </>;
}

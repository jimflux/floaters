import { useState, type Dispatch, type SetStateAction } from "react";
import { weekKey, type Plan, type forecast } from "@/lib/resources";

type Model = ReturnType<typeof forecast>;
const number = (value: number) => Number(value.toFixed(2));
const dateLabel = (date: string) =>
  new Date(date).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

function Quantity({
  hours,
  scale,
  label,
  onChange,
  min = 0,
  disabled=false,
}: {
  hours: number;
  scale: number;
  label: string;
  onChange: (h: number) => void;
  min?: number;
  disabled?: boolean;
}) {
  return (
    <input
      disabled={disabled}
      aria-label={label}
      key={hours + "-" + scale}
      type="number"
      min={min / scale}
      step="any"
      defaultValue={number(hours / scale)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      onBlur={(e) => {
        const input = e.currentTarget;
        const quantity = Number(input.value) * scale;
        if (
          input.value !== "" &&
          input.validity.valid &&
          Number.isFinite(quantity) &&
          quantity >= min
        ) {
          if (Number(input.value) !== number(hours / scale)) onChange(quantity);
        } else input.value = String(number(hours / scale));
      }}
    />
  );
}
export default function ClientWorkGrid({
  model,
  setPlan,
}: {
  model: Model;
  setPlan: Dispatch<SetStateAction<Plan>>;
}) {
  const [open, setOpen] = useState("");
  const [units, setUnits] = useState<Record<string, boolean>>({});
  const weeks = [...new Set(model.days.map((d) => weekKey(d.date)))];
  const rows = model.rows.filter(
    (r) =>
      r.commitment ||
      Object.values(r.weeks).some((w) => w.hours > 0 || w.base > 0) ||
      r.id.startsWith("local:"),
  );
  const selected = model.days.filter((d) => weekKey(d.date) === open);
  function change(
    row: Model["rows"][number],
    key: string,
    hours: number,
    date?: string,
  ) {
    setPlan((p) => {
      const id = row.id + "|" + key;
      const w = row.weeks[key];
      const pins = { ...w.pins };
      if (date) {
        if (hours) pins[date] = hours;
        else delete pins[date];
      }
      const placed = Object.values(pins).reduce((a, b) => a + b, 0);
      return {
        ...p,
        allocations: {
          ...p.allocations,
          [id]: { hours: Math.max(placed, date ? w.hours : hours), pins },
        },
      };
    });
  }
  const balance = (hours: number) =>
    number(Math.abs(hours)) + "h " + (hours < -0.005 ? "over" : "free");
  return (
    <div className="rp-work">
      <h2>Client work plan</h2>
      {!rows.length ? (
        <p>
          Add an estimated job under Work and time off, or connect BurnBar to
          see your client budgets here.
        </p>
      ) : (
        <>
          <p>
            Edit a weekly total, then open the week to place hours on days.
            Unplaced hours are spread across working days for the forecast.
            Changes stay in this browser.
          </p>
          <div className="rp-grid-scroll">
            <table>
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Commitment</th>
                  <th>Logged¹</th>
                  {weeks.map((k) => (
                    <th key={k}>
                      <button
                        type="button"
                        aria-expanded={open === k}
                        onClick={() => setOpen(open === k ? "" : k)}
                      >
                        {dateLabel(
                          model.days.find((d) => weekKey(d.date) === k).date,
                        )}{" "}
                        {open === k ? "▾" : "▸"}
                      </button>
                    </th>
                  ))}
                  <th>Left to allocate</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const scale = units[row.id] ? row.unit : 1;
                  const unit = units[row.id] ? "d" : "h";
                  const values = weeks.map((k) => row.weeks[k]);
                  const committed =
                    row.commitment ?? values.reduce((n, w) => n + w.base, 0);
                  const left =
                    committed -
                    row.logged -
                    values.reduce((n, w) => n + w.hours, 0);
                  return (
                    <tr key={row.id}>
                      <th>
                        {row.name}{" "}
                        <select
                          aria-label={"Unit for " + row.name}
                          value={unit}
                          onChange={(e) =>
                            setUnits({
                              ...units,
                              [row.id]: e.target.value === "d",
                            })
                          }
                        >
                          <option value="h">hours</option>
                          <option value="d">days ({number(row.unit)}h)</option>
                        </select>
                      </th>
                      <td>
                        {number(committed / scale)}
                        {unit}
                      </td>
                      <td>
                        {number(row.logged / scale)}
                        {unit}
                      </td>
                      {weeks.map((k) => (
                        <td key={k}>
                          <Quantity disabled={row.fixed}
                            label={
                              row.name +
                              " week of " +
                              k.slice(8) +
                              " in " +
                              unit
                            }
                            hours={row.weeks[k].hours}
                            scale={scale}
                            min={Object.values(row.weeks[k].pins).reduce(
                              (n, h) => n + h,
                              0,
                            )}
                            onChange={(h) => change(row, k, h)}
                          />
                        </td>
                      ))}
                      <td>
                        {number(Math.abs(left) / scale)}
                        {unit}
                        {left < -0.005 ? " over" : ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th colSpan={3}>Weekly balance</th>
                  {weeks.map((k) => (
                    <td key={k}>
                      {balance(
                        model.days
                          .filter((d) => weekKey(d.date) === k)
                          .reduce((n, d) => n + d.capacity - d.booked, 0),
                      )}
                    </td>
                  ))}
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          <small>
            ¹ Logged hours are available for current-month BurnBar retainers.
            Other commitments show the forecast for this month.
          </small>
          {selected.length > 0 && (
            <>
              <h3>Week of {dateLabel(open.slice(8))}</h3>
              <div className="rp-grid-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Client</th>
                      {selected.map((d) => (
                        <th key={d.date}>
                          {new Date(d.date).toLocaleDateString("en-GB", {
                            weekday: "short",
                            day: "numeric",
                            timeZone: "UTC",
                          })}
                        </th>
                      ))}
                      <th>Still to place</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const w = row.weeks[open],
                        scale = units[row.id] ? row.unit : 1;
                      return (
                        <tr key={row.id}>
                          <th>
                            {row.name} ({units[row.id] ? "d" : "h"})
                          </th>
                          {selected.map((d) => (
                            <td key={d.date}>
                              {d.capacity > 0 || w.pins[d.date] ? (
                                <>
                                  <Quantity disabled={row.fixed}
                                    label={row.name + " on " + d.date}
                                    hours={w.pins[d.date] || 0}
                                    scale={scale}
                                    onChange={(h) =>
                                      change(row, open, h, d.date)
                                    }
                                  />
                                  {row.dailyHours[d.date] >
                                    (w.pins[d.date] || 0) + 0.005 && (
                                    <small>
                                      {number(row.dailyHours[d.date] / scale)}
                                      {units[row.id] ? "d" : "h"} forecast
                                    </small>
                                  )}
                                  {!d.capacity && <strong>Needs moving</strong>}
                                </>
                              ) : (
                                "Off"
                              )}
                            </td>
                          ))}
                          <td>
                            {number(w.unplaced / scale)}
                            {units[row.id] ? "d" : "h"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th>Forecast balance</th>
                      {selected.map((d) => (
                        <td key={d.date}>{balance(d.capacity - d.booked)}</td>
                      ))}
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

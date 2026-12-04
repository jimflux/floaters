import React, { useEffect, useRef, useState } from "react";
import { forecast, validDay } from "../../lib/resources";
import { transfer, identity } from "./allocations";
import { today } from "./dates";

const format = (n) => n.toLocaleString("en-GB", { maximumFractionDigits: 2 });
const dateLabel = (day) =>
  new Date(day).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

export default function BlockEditor({
  plan,
  client,
  entries,
  dates,
  destination,
  close,
  save,
  endOf,
}) {
  const dialog = useRef(null);
  useEffect(() => {
    dialog.current.showModal();
  }, []);
  const [from, setFrom] = useState(dates[0]);
  const parts = entries.filter((r) => r.dailyHours[from] > 0);
  const [id, setId] = useState(parts[0].id);
  const row = parts.find((r) => r.id === id) || parts[0];
  const available = row.dailyHours[from];
  const [to, setTo] = useState(destination || "");
  const [amount, setAmount] = useState(String(available));
  const [clientName, setClientName] = useState("");
  function changeSource(day, r) {
    setFrom(day);
    setId(r.id);
    setAmount(String(r.dailyHours[day]));
    setClientName("");
  }
  const hours = Number(amount);
  const validDate = validDay(to) && to >= today && to <= endOf && to !== from;
  const target = validDate ? forecast(plan, to, to, 0).days[0] : null;
  const local = plan.bookings.find((b) => "local:" + b.id === row.id);
  const linked = !!local?.googleEventIds;
  const canMove =
    !linked && target?.capacity > 0 && hours > 0 && hours <= available;
  const moved = canMove ? transfer(plan, row.id, from, to, hours) : plan;
  const projected = canMove ? forecast(moved, to, to, 0).days[0] : null;
  const job = identity(local, client).job;
  const rename =
    local &&
    client === "New client" &&
    clientName.trim() &&
    clientName.trim() !== client;
  function apply() {
    let result = moved;
    if (rename)
      result = {
        ...result,
        bookings: result.bookings.map((b) => {
          const old = identity(b, "");
          return b.kind === "work" && old.client === client && old.job === job
            ? {
                ...b,
                client: clientName.trim(),
                job,
                name: [clientName.trim(), job].filter(Boolean).join(" · "),
              }
            : b;
        }),
      };
    save(
      result,
      canMove
        ? format(hours) + "h moved to " + dateLabel(to)
        : "Client updated",
    );
  }
  return (
    <dialog
      ref={dialog}
      className="blockeditor"
      aria-labelledby="edit-title"
      onCancel={close}
    >
      <header>
        <div>
          <small>{client}</small>
          <h2 id="edit-title">Edit work block</h2>
        </div>
        <button aria-label="Close editor" onClick={close}>
          ×
        </button>
      </header>
      {dates.length > 1 && (
        <label>
          Scheduled day
          <select
            value={from}
            onChange={(e) =>
              changeSource(
                e.target.value,
                entries.find((r) => r.dailyHours[e.target.value] > 0),
              )
            }
          >
            {dates.map((d) => (
              <option key={d} value={d}>
                {dateLabel(d)}
              </option>
            ))}
          </select>
        </label>
      )}
      {parts.length > 1 && (
        <label>
          Work item
          <select
            value={row.id}
            onChange={(e) =>
              changeSource(
                from,
                parts.find((r) => r.id === e.target.value),
              )
            }
          >
            {parts.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} · {format(r.dailyHours[from])}h
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="blockcaption">
        <b>{dateLabel(from)}</b> · {format(available)}h scheduled
        {job && " · " + job}
      </p>
      {local && client === "New client" && (
        <label>
          Assign this job to a client
          <input
            value={clientName}
            placeholder="Client name"
            onChange={(e) => setClientName(e.target.value)}
          />
        </label>
      )}
      {linked ? (
        <p>These dates follow the linked event in Flux Google Calendar.</p>
      ) : (
        <>
          <div className="movefields">
            <label>
              Move to
              <input
                type="date"
                min={today}
                max={endOf}
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
            <label>
              Hours to move
              <input
                type="number"
                min="0"
                max={available}
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
          </div>
          <div className="portion">
            <button onClick={() => setAmount(String(available / 2))}>
              Half block
            </button>
            <button onClick={() => setAmount(String(available))}>
              Whole block
            </button>
          </div>
          <div className="distribution">
            <div>
              <b>{dateLabel(from)}</b>
              <span>
                {format(canMove ? available - hours : available)}h stays
              </span>
            </div>
            <div>
              <b>{validDate ? dateLabel(to) : "Destination"}</b>
              <span>{format(canMove ? hours : 0)}h moves</span>
            </div>
          </div>
          <p aria-live="polite">
            {projected
              ? projected.excess > 0
                ? format(projected.excess) + "h over target on " + dateLabel(to)
                : format(projected.free) +
                  "h free on " +
                  dateLabel(to) +
                  " after this move"
              : hours <= 0 || hours > available
                ? "Choose up to " + format(available) + " hours."
                : target && !target.capacity
                  ? "This is a day off. Choose a working day."
                  : "Choose a different working day."}
          </p>
        </>
      )}
      <footer>
        <button onClick={close}>{linked ? "Close" : "Cancel"}</button>
        {!linked && (
          <button
            className="primary"
            disabled={!canMove && !(rename && !to)}
            onClick={apply}
          >
            {canMove
              ? hours === available
                ? "Move block"
                : "Split block"
              : rename && !to
                ? "Save client"
                : "Move hours"}
          </button>
        )}
      </footer>
    </dialog>
  );
}

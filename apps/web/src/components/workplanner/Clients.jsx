import React, { useEffect, useRef, useState } from "react";
import logos from "./logos.json";
import { forecast, nextDay } from "../../lib/resources";
import { identity } from "./allocations";

const number = (n) => n.toLocaleString("en-GB", { maximumFractionDigits: 2 });
export function websiteHost(value) {
  if (!value?.trim()) return "";
  try {
    const text = value.trim();
    const url = new URL(text.includes("://") ? text : "https://" + text);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      !url.hostname.includes(".") ||
      /\s/.test(text)
    )
      return "";
    return url.hostname;
  } catch {
    return "";
  }
}
export function ClientMark({ name, website }) {
  const builtin = Object.hasOwn(logos, name) && logos[name];
  const host = websiteHost(website);
  const [failed, setFailed] = useState([]);
  const sources = host
    ? [
        "https://www.google.com/s2/favicons?sz=128&domain=" +
          encodeURIComponent(host),
        "https://" + host + "/favicon.ico",
      ]
    : [];
  const src = sources.find((url) => !failed.includes(url));
  if (builtin) return <img alt={name} src={builtin} />;
  return (
    <span className="clientmark">
      {src ? (
        <img
          src={src}
          onError={() => setFailed((previous) => [...previous, src])}
          alt=""
          referrerPolicy="no-referrer"
        />
      ) : (
        <i aria-hidden="true">{name.charAt(0).toUpperCase()}</i>
      )}
      <b>{name}</b>
    </span>
  );
}

function Profile({ name, profile, importedBudget, close, save }) {
  const dialog = useRef(null);
  useEffect(() => {
    dialog.current.showModal();
  }, []);
  const [site, S] = useState(profile.website || ""),
    [budget, B] = useState(profile.monthlyHours ?? "");
  const valid =
    (!site.trim() || websiteHost(site)) &&
    (budget === "" || (Number.isFinite(+budget) && +budget >= 0));
  return (
    <dialog
      ref={dialog}
      className="blockeditor"
      aria-labelledby="profile-title"
      onCancel={close}
    >
      <header>
        <h2 id="profile-title">{name}</h2>
        <button aria-label="Close client" onClick={close}>
          ×
        </button>
      </header>
      <label>
        Website for logo
        <input
          placeholder="company.com"
          value={site}
          onChange={(e) => S(e.target.value)}
        />
      </label>
      {!importedBudget && (
        <label>
          Monthly commitment (hours)
          <input
            type="number"
            step="any"
            min="0"
            placeholder="Optional"
            value={budget}
            onChange={(e) => B(e.target.value)}
          />
        </label>
      )}
      <p>
        {importedBudget
          ? "The monthly commitment comes from BurnBar."
          : "A monthly commitment applies to each month of this plan."}
      </p>
      <footer>
        <button onClick={close}>Cancel</button>
        <button
          className="primary"
          disabled={!valid}
          onClick={() =>
            save({
              website: websiteHost(site),
              monthlyHours: budget === "" ? null : +budget,
            })
          }
        >
          Save client
        </button>
      </footer>
    </dialog>
  );
}

export function ClientMonth({
  month,
  onMonth,
  plan,
  setPlan,
  clients,
  min,
  max,
}) {
  const [profileName, P] = useState("");
  const first = month + "-01";
  const last = nextDay(
    new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 1))
      .toISOString()
      .slice(0, 10),
    -1,
  );
  const { rows } = forecast(plan, first, last, 0);
  const bookings = new Map(plan.bookings.map((b) => ["local:" + b.id, b]));
  const totals = new Map();
  for (const row of rows) {
    const key = identity(bookings.get(row.id), row.name).client.toLowerCase();
    totals.set(
      key,
      (totals.get(key) || 0) +
        Object.values(row.dailyHours).reduce((a, b) => a + b, 0),
    );
  }
  const imported = (name) =>
    plan.snapshot?.clients?.find(
      (c) => c.name.toLowerCase() === name.toLowerCase(),
    );
  const profiles = plan.clientProfiles || {};
  return (
    <section className="clientmonth">
      <header>
        <h2>Client commitments</h2>
        <input
          aria-label="Commitment month"
          type="month"
          value={month}
          min={min}
          max={max}
          onChange={(e) => {
            if (e.target.value && e.target.validity.valid)
              onMonth(e.target.value);
          }}
        />
      </header>
      <div className="clientcards">
        {clients.map((name) => {
          const c = imported(name),
            key = name.toLowerCase(),
            profile = Object.hasOwn(profiles, key) ? profiles[key] : {};
          const currentMonth = plan.snapshot?.asOf.slice(0, 7) === month;
          const contract = c?.monthly
            ? (c.monthlyBudgets?.[month] ??
              (currentMonth ? c.commitment : null))
            : profile.monthlyHours;
          const planned = totals.get(key) || 0,
            logged = c?.monthly && currentMonth ? c.logged || 0 : 0;
          const remaining = contract - planned - logged;
          return (
            <button
              key={name}
              className="clientcard"
              aria-label={"Edit " + name + " client"}
              onClick={() => P(name)}
            >
              <ClientMark name={name} website={profile.website} />
              <strong>
                {number(contract ?? planned)}
                <em>h</em>
                <small>{contract != null ? " / month" : " scheduled"}</small>
              </strong>
              <span>
                {contract != null && c?.hoursPerDay > 0
                  ? number(contract / c.hoursPerDay) +
                    " days × " +
                    number(c.hoursPerDay) +
                    "h"
                  : contract == null
                    ? "No monthly budget set"
                    : "Monthly commitment"}
              </span>
              {contract != null && (
                <>
                  <meter
                    aria-label={name + " commitment scheduled or logged"}
                    min={0}
                    max={contract || 1}
                    value={Math.min(contract, planned + logged)}
                  />
                  <span>
                    {number(planned)}h scheduled
                    {logged > 0 ? " · " + number(logged) + "h logged" : ""} ·{" "}
                    <b>
                      {remaining === 0
                        ? "Fully placed"
                        : number(Math.abs(remaining)) +
                          (remaining > 0 ? "h to place" : "h over")}
                    </b>
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>
      {profileName && (
        <Profile
          name={profileName}
          importedBudget={imported(profileName)?.monthly}
          profile={
            Object.hasOwn(profiles, profileName.toLowerCase())
              ? profiles[profileName.toLowerCase()]
              : {}
          }
          close={() => P("")}
          save={(value) => {
            setPlan((p) => ({
              ...p,
              clientProfiles: {
                ...p.clientProfiles,
                [profileName.toLowerCase()]: value,
              },
            }));
            P("");
          }}
        />
      )}
    </section>
  );
}

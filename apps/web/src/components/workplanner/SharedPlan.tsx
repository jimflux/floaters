import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { inflateSync } from "fflate";
import { resourceBooking } from "@floaters/mcp-tools/resources";
import type { Plan } from "../../lib/resources";

const localRevision = "floaters.shared-resource-revision";
const endpoint = "/api/resources/plan";
function readIncomingBookings() {
    let hash='';
    try {hash=sessionStorage.getItem('floaters.incomingBookings')||'';} catch{return null;}
    if (!hash.startsWith("#resource-bookings=") || hash.length > 60000)
      return null;
    try {
      const payload = hash.slice(19);
      let json: string;
      if (payload.startsWith("deflate.")) {
        const bytes = Uint8Array.from(atob(payload.slice(8).replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
        const decoded = inflateSync(bytes, {out: new Uint8Array(60001)});
        if (decoded.length > 60000) return null;
        json = new TextDecoder("utf-8", {fatal: true}).decode(decoded);
      } else {
        json = decodeURIComponent(payload);
      }
      const result = resourceBooking
        .array()
        .max(300)
        .safeParse(JSON.parse(json));
      return result.success && result.data.length ? result.data : null;
    } catch {
      return null;
    }
  }

export default function SharedPlan({
  plan,
  setPlan,
  onShowDate,
}: {
  plan: Plan;
  onShowDate: (date: string) => void;
  setPlan: Dispatch<SetStateAction<Plan>>;
}) {
  const [busy, B] = useState(false),
    [message, M] = useState(""),
    [available, A] = useState(false);
  const revision = useRef<string | null>(null);
  const latestPlan = useRef(plan);
  latestPlan.current = plan;
  const [ready, R] = useState(false);
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    try {
      revision.current = localStorage.getItem(localRevision);
    } catch {}
    const controller = new AbortController();
    fetch(endpoint, {
      headers: { "X-Floaters-Client": "web" },
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const data = await r.json();
        if (controller.signal.aborted) return;
        A(!!data.revision);
        R(true);
        const local = latestPlan.current;
        const fresh = !revision.current && !local.bookings.length && !local.weekdays &&
          !Object.keys(local.allocations ?? {}).length && !Object.keys(local.clientProfiles ?? {}).length &&
          (local.daily === 6 || local.daily === local.snapshot?.capacity);
        if (fresh && data.plan && data.revision) {
          setPlan(p => ({ ...data.plan, snapshot: p.snapshot }));
          revision.current = data.revision;
          try { localStorage.setItem(localRevision, data.revision); } catch {}
          M("Shared plan loaded.");
        } else if (data.revision !== revision.current && data.plan) {
          M("A newer shared plan is available to load.");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          M("Shared plan unavailable. Your edits are saved on this device.");
      }).finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, []);
  const [incoming, I] = useState(readIncomingBookings);
  const [expanded,setExpanded]=useState(Boolean(incoming));
  const [useIncomingDates, setUseIncomingDates] = useState(false);
  useEffect(() => {
    function receive() {
      const bookings = readIncomingBookings();
      I(bookings);
      setUseIncomingDates(false);
      if (bookings) setExpanded(true);
    }
    window.addEventListener("floaters:incoming-bookings", receive);
    return () => window.removeEventListener("floaters:incoming-bookings", receive);
  }, []);
  const changed = new Set(incoming?.filter(b => {
    const prior = plan.bookings.find(item => item.id === b.id);
    if (!prior || !b.schedule) return false;
    return prior.start !== b.start || prior.end !== b.end || prior.hours !== b.hours ||
      Object.keys(prior.schedule ?? {}).length !== Object.keys(b.schedule).length ||
      Object.entries(b.schedule).some(([date, hours]) => prior.schedule?.[date] !== hours);
  }).map(b => b.id));
  function addIncoming() {
    setPlan((p) => {
      const retained = p.bookings.filter(b => !(useIncomingDates && changed.has(b.id)));
      const existing = new Set(retained.map(b => b.id));
      return {
        ...p,
        ...(useIncomingDates && p.allocations ? {
          allocations: Object.fromEntries(Object.entries(p.allocations).filter(([key]) =>
            ![...changed].some(id => key.startsWith("local:" + id + "|")))),
        } : {}),
        bookings: [
          ...retained,
          ...incoming.filter((b) => !existing.has(b.id) && existing.add(b.id)),
        ],
      };
    });
    const first = incoming.flatMap(b => {
      const dates = Object.keys(b.schedule ?? {});
      return dates.length ? dates : [b.start];
    }).sort()[0];
    if (first) onShowDate(first);
    history.replaceState(null, "", "#resources");
    try{sessionStorage.removeItem("floaters.incomingBookings")}catch{}
    I(null);
    M(
      "Bookings added on this device. Save the shared plan to use them through MCP.",
    );
  }
  async function sync(save: boolean) {
    B(true);
    M("");
    try {
      const { snapshot, ...local } = plan;
      const response = await fetch(endpoint, {
        method: save ? "PUT" : "GET",
        headers: {
          "X-Floaters-Client": "web",
          ...(save ? { "Content-Type": "application/json" } : {}),
        },
        cache: "no-store",
        ...(save
          ? {
              body: JSON.stringify({ plan: local, revision: revision.current }),
            }
          : {}),
      });
      if (!response.ok)
        throw new Error(
          response.status === 409
            ? "The shared plan has changed. Load the latest version before saving."
            : "Could not reach the shared plan.",
        );
      const data = await response.json();
      if (!save && data.plan)
        setPlan((p) => ({ ...data.plan, snapshot: p.snapshot }));
      revision.current = data.revision;
      try {
        if (data.revision) localStorage.setItem(localRevision, data.revision);
        else localStorage.removeItem(localRevision);
      } catch {}
      A(!!data.plan);
      R(true);
      M(
        !data.plan
          ? "No shared plan yet."
          : save
            ? "Plan saved for Flux Apps MCP."
            : "Shared plan loaded.",
      );
    } catch (e) {
      M(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <details className="detail" open={expanded} onToggle={event=>setExpanded(event.currentTarget.open)}>
      <summary>Shared plan &amp; MCP</summary>
      <a href="/connect-flux-apps">Connect Floaters to Flux Apps MCP</a>
      <p>
        Save these bookings for your other devices and the Flux Apps connector.
        Loading replaces the bookings on this device.
      </p>
      {changed.size > 0 && (
        <label><input type="checkbox" checked={useIncomingDates} onChange={e => setUseIncomingDates(e.target.checked)} />
          Use the dates in this link for {changed.size} existing {changed.size === 1 ? "booking" : "bookings"}
        </label>
      )}
      {incoming && (
        <button className="rp-add" disabled={checking || busy} onClick={addIncoming}>
          Show {incoming.length} {new Set(incoming.map(b => b.client)).size === 1 && incoming[0].client ? incoming[0].client + " " : ""}{incoming.length === 1 ? "booking" : "bookings"} on timeline
        </button>
      )}
      <div className="rp-actions">
        <button
          className="rp-add"
          disabled={!ready || busy}
          onClick={() => sync(true)}
        >
          Save shared plan
        </button>
        <button
          disabled={busy || (ready && !available)}
          onClick={() => sync(false)}
        >
          Load shared plan
        </button>
      </div>
      <p role="status">{message}</p>
    </details>
  );
}

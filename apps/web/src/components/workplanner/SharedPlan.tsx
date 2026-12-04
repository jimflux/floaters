import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { resourceBooking } from "@floaters/mcp-tools/resources";
import type { Plan } from "../../lib/resources";

const localRevision = "floaters.shared-resource-revision";
const endpoint = "/api/resources/plan";
export default function SharedPlan({
  plan,
  setPlan,
}: {
  plan: Plan;
  setPlan: Dispatch<SetStateAction<Plan>>;
}) {
  const [busy, B] = useState(false),
    [message, M] = useState(""),
    [available, A] = useState(false);
  const revision = useRef<string | null>(null);
  const [ready, R] = useState(false);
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
        if (data.revision !== revision.current && data.plan)
          M("A shared plan is available to load.");
      })
      .catch(() => {
        if (!controller.signal.aborted)
          M("Shared plan unavailable. Your edits are saved on this device.");
      });
    return () => controller.abort();
  }, []);
  const [incoming, I] = useState(() => {
    let hash='';
    try {hash=sessionStorage.getItem('floaters.incomingBookings')||'';} catch{return null;}
    if (!hash.startsWith("#resource-bookings=") || hash.length > 60000)
      return null;
    try {
      const result = resourceBooking
        .array()
        .max(300)
        .safeParse(JSON.parse(decodeURIComponent(hash.slice(19))));
      return result.success ? result.data : null;
    } catch {
      return null;
    }
  });
  const [expanded,setExpanded]=useState(Boolean(incoming));
  function addIncoming() {
    setPlan((p) => {
      const existing = new Set(p.bookings.map((b) => b.id));
      return {
        ...p,
        bookings: [
          ...p.bookings,
          ...incoming.filter((b) => !existing.has(b.id) && existing.add(b.id)),
        ],
      };
    });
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
      {incoming && (
        <button className="rp-add" onClick={addIncoming}>
          Add {incoming.length} prototype bookings to this device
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

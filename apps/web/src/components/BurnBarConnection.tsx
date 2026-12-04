import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { parseSnapshot, type Plan, type Booking } from "@/lib/resources";

const endpoint = "https://burn.flux.am/api/resources";
export default function BurnBarConnection({
  plan,
  setPlan,
}: {
  plan: Plan;
  setPlan: Dispatch<SetStateAction<Plan>>;
}) {
  const [status, setStatus] = useState("Connecting to BurnBar…");
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);
  const refresh = useCallback(async () => {
    const n = ++latest.current;
    try {
      const res = await fetch(endpoint, {
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok)
        throw new Error(
          res.status === 401
            ? "Sign in to BurnBar, then refresh."
            : "BurnBar could not load your forecast.",
        );
      const snapshot = parseSnapshot(await res.json());
      if (!Array.isArray(snapshot.timeOff) || snapshot.revision === undefined)
        throw new Error("Update BurnBar to connect this planner.");
      if (n !== latest.current) return;
      setPlan((p) => ({
        ...p,
        snapshot,
        daily:
          snapshot.capacity && (!p.snapshot || p.daily === p.snapshot.capacity)
            ? snapshot.capacity
            : p.daily,
        bookings: p.bookings.filter(
          (b) =>
            !(
              b.kind === "leave" && snapshot.timeOff.some((t) => t.id === b.id)
            ),
        ),
      }));
      setOnline(true);
      setStatus("Connected to BurnBar");
    } catch (e) {
      if (n !== latest.current) return;
      setOnline(false);
      setStatus(
        e instanceof TypeError
          ? "BurnBar is unreachable. Showing the plan on this device."
          : (e as Error).message,
      );
    }
  }, [setPlan]);
  useEffect(() => {
    void refresh();
    const visible = () => {
      if (!document.hidden) void refresh();
    };
    const timer = window.setInterval(visible, 60000);
    window.addEventListener("focus", visible);
    return () => {
      latest.current++;
      clearInterval(timer);
      window.removeEventListener("focus", visible);
    };
  }, [refresh]);
  async function sync(
    action: "add" | "remove",
    item: Pick<Booking, "id" | "name" | "start" | "end">,
  ) {
    if (
      !window.confirm(
        (action === "add" ? "Add " : "Remove ") +
          item.name +
          " (" +
          item.start +
          " – " +
          item.end +
          ") " +
          (action === "add" ? "in" : "from") +
          " BurnBar?",
      )
    )
      return;
    setBusy(true);
    try {
      const res = await fetch(endpoint + "/time-off", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-Burn-Client": "floaters",
        },
        body: JSON.stringify({
          action,
          id: item.id,
          note: item.name,
          start: item.start,
          end: item.end,
          revision: plan.snapshot?.revision,
        }),
      });
      if (res.status === 409) {
        await refresh();
        throw new Error(
          "BurnBar changed. Review the updated plan before syncing again.",
        );
      }
      if (!res.ok)
        throw new Error(
          "BurnBar did not accept the change. Refresh before trying again.",
        );
      await refresh();
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rp-connection">
      <h3>BurnBar</h3>
      <p role="status">{status}</p>
      {!online && (
        <a href="https://burn.flux.am/" target="_blank" rel="noreferrer">
          Open BurnBar to sign in
        </a>
      )}{" "}
      <button type="button" disabled={busy} onClick={refresh}>
        Refresh connection
      </button>
      {plan.bookings
        .filter((b) => b.kind === "leave")
        .map((b) => (
          <div key={b.id} className="rp-item">
            <span>{b.name} · local time off</span>
            <button disabled={!online || busy} onClick={() => sync("add", b)}>
              Sync to BurnBar
            </button>
          </div>
        ))}
      {plan.snapshot?.timeOff
        ?.filter((t) => t.end >= plan.snapshot.asOf)
        .map((t) => (
          <div key={t.id} className="rp-item">
            <div>
              {t.note || "Time off"}
              <small>
                {t.start} – {t.end} · BurnBar
              </small>
            </div>
            <button
              disabled={!online || busy}
              onClick={() =>
                sync("remove", { ...t, name: t.note || "Time off" })
              }
            >
              Remove from BurnBar
            </button>
          </div>
        ))}
    </div>
  );
}

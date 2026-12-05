import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/figtree";
import "./index.css";

// Keep a prototype transfer on-device, including during a sign-in round trip.
function captureBookings() {
  if (!location.hash.startsWith('#resource-bookings=')) return;
  try {
    if (location.hash.length<=60000) sessionStorage.setItem('floaters.incomingBookings',location.hash);
  } catch { /* Storage may be disabled. */ } finally {
    history.replaceState(null,'','#resources');
    window.dispatchEvent(new Event('floaters:incoming-bookings'));
  }
}

captureBookings();
window.addEventListener("hashchange", captureBookings);

createRoot(document.getElementById("root")!).render(<App />);

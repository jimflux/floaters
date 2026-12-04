import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/figtree";
import "./index.css";

// Keep a prototype transfer on-device, including during a sign-in round trip.
if (location.hash.startsWith('#resource-bookings=')) {
  try {
    if (location.hash.length<=60000) sessionStorage.setItem('floaters.incomingBookings',location.hash);
  } catch { /* Storage may be disabled. */ } finally {
    history.replaceState(null,'','#resources');
  }
}

createRoot(document.getElementById("root")!).render(<App />);

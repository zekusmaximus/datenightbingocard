import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { initClock } from "./lib/clock";
import { takeInvitationFromAddress } from "./lib/links";
import { initPwa, reloadOnStaleCode } from "./pwa";

initClock();
// Before anything is drawn or routed: the code leaves the address for good.
takeInvitationFromAddress();
initPwa();
reloadOnStaleCode();

createRoot(document.getElementById("root")!).render(<App />);

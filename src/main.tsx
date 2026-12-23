import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { initClock } from "./lib/clock";
import { initPwa, reloadOnStaleCode } from "./pwa";

initClock();
initPwa();
reloadOnStaleCode();

createRoot(document.getElementById("root")!).render(<App />);

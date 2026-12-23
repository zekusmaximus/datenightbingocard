import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { initClock } from "./lib/clock";
import { initPwa } from "./pwa";

initClock();
initPwa();

createRoot(document.getElementById("root")!).render(<App />);

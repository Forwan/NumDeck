import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { isMobileCompanionMode } from "./lib/mobileAuth";
import "./styles/globals.css";

const App = lazy(() => import("./App").then((m) => ({ default: m.App })));
const HudApp = lazy(() => import("./hud/HudApp").then((m) => ({ default: m.HudApp })));
const MobileApp = lazy(() => import("./mobile/MobileApp"));

const params = new URLSearchParams(window.location.search);
const windowMode = params.get("window");
const isMobile = isMobileCompanionMode();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Suspense
      fallback={
        <div className="flex h-full w-full items-center justify-center bg-[#0c0e14] text-xs text-zinc-400">
          Loading NumDeck...
        </div>
      }
    >
      {isMobile ? <MobileApp /> : windowMode === "hud" ? <HudApp /> : <App />}
    </Suspense>
  </StrictMode>
);

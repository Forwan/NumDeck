import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { HudApp } from "./hud/HudApp";
import "./styles/globals.css";

const params = new URLSearchParams(window.location.search);
const windowMode = params.get("window");

createRoot(document.getElementById("root")!).render(
  <StrictMode>{windowMode === "hud" ? <HudApp /> : <App />}</StrictMode>
);

import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App.jsx";
import { removeLegacyNvidiaStorage } from "./config/apiKey.js";
import "./index.css";

// Dev-only evaluation page: /?eval=deep-research. The dead branch is removed from the production build.
async function start() {
  removeLegacyNvidiaStorage();
  const Root =
    import.meta.env.DEV && new URLSearchParams(window.location.search).get("eval") === "deep-research"
      ? (await import("./dev/DeepResearchEval.jsx")).DeepResearchEval
      : App;
  ReactDOM.createRoot(document.getElementById("root")).render(
    <React.StrictMode>
      <Root />
    </React.StrictMode>
  );
}

start();

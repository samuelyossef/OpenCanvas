import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App.jsx";
import { removeLegacyNvidiaStorage } from "./config/apiKey.js";
import "./index.css";

// Dev-only evaluation pages: /?eval=deep-research and /?eval=decisions. The dead branch is removed from the production build.
async function start() {
  removeLegacyNvidiaStorage();
  let Root = App;
  if (import.meta.env.DEV) {
    const page = new URLSearchParams(window.location.search).get("eval");
    if (page === "deep-research") Root = (await import("./dev/DeepResearchEval.jsx")).DeepResearchEval;
    if (page === "decisions") Root = (await import("./dev/DecisionsEval.jsx")).DecisionsEval;
  }
  ReactDOM.createRoot(document.getElementById("root")).render(
    <React.StrictMode>
      <Root />
    </React.StrictMode>
  );
}

start();

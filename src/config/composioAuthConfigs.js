// The person's own Composio auth config ids ("ac_...", one per app), kept only in this browser.
// An id is not a secret, but it is still stored in localStorage and never in code or logs.
import { isComposioAuthConfigId } from "../services/composio.js";

const STORAGE_KEY = "espaco-branco:composio-auth-configs";

function readAll() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function getComposioAuthConfigId(toolkit) {
  const id = readAll()[toolkit];
  return isComposioAuthConfigId(id) ? id : "";
}

/** Saves the id for one app. An empty value removes it. Returns false when the id is not valid. */
export function setComposioAuthConfigId(toolkit, value) {
  const clean = String(value || "").trim();
  const all = readAll();
  if (!clean) {
    delete all[toolkit];
  } else if (isComposioAuthConfigId(clean)) {
    all[toolkit] = clean;
  } else {
    return false;
  }
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  return true;
}

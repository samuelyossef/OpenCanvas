import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  },
};

const { getComposioAuthConfigId, setComposioAuthConfigId } = await import("./composioAuthConfigs.js");

beforeEach(() => store.clear());

test("saves and reads the auth config id per app", () => {
  assert.equal(setComposioAuthConfigId("twitter", "ac_abc123"), true);
  assert.equal(getComposioAuthConfigId("twitter"), "ac_abc123");
  assert.equal(getComposioAuthConfigId("notion"), "");
});

test("refuses anything that is not an auth config id", () => {
  assert.equal(setComposioAuthConfigId("twitter", "ak_secret_key_value"), false);
  assert.equal(setComposioAuthConfigId("twitter", "ac_bad id"), false);
  assert.equal(getComposioAuthConfigId("twitter"), "");
});

test("an empty value removes the id for that app only", () => {
  setComposioAuthConfigId("twitter", "ac_one");
  setComposioAuthConfigId("notion", "ac_two");
  setComposioAuthConfigId("twitter", "");
  assert.equal(getComposioAuthConfigId("twitter"), "");
  assert.equal(getComposioAuthConfigId("notion"), "ac_two");
});

test("ignores corrupted storage", () => {
  store.set("espaco-branco:composio-auth-configs", "{not json");
  assert.equal(getComposioAuthConfigId("twitter"), "");
});

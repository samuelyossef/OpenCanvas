// Tests for custom instructions: storage, on/off, empty, and size limit.
// Uses an in-memory localStorage; no test touches the real browser.
import test from "node:test";
import assert from "node:assert/strict";

function createLocalStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear(),
  };
}

globalThis.window = { localStorage: createLocalStorage() };

const {
  USER_INSTRUCTIONS_MAX_LENGTH,
  getUserInstructions,
  setUserInstructions,
  isUserInstructionsEnabled,
  setUserInstructionsEnabled,
  buildUserInstructionsPart,
  withUserInstructions,
} = await import("./userInstructions.js");

const RULE = "Sempre me chame de Sam no início de cada resposta";

test("nothing saved: empty and on by default", () => {
  window.localStorage.clear();
  assert.equal(getUserInstructions(), "");
  assert.equal(isUserInstructionsEnabled(), true);
  assert.equal(buildUserInstructionsPart(), null);
});

test("saved text becomes a system part, with the user's rule", () => {
  window.localStorage.clear();
  setUserInstructions(RULE);
  const part = buildUserInstructionsPart();
  assert.ok(part);
  assert.ok(part.text.includes(RULE));
  assert.ok(part.text.startsWith("Instruções personalizadas do usuário"));
});

test("off: does not generate a part, even with saved text", () => {
  window.localStorage.clear();
  setUserInstructions(RULE);
  setUserInstructionsEnabled(false);
  assert.equal(isUserInstructionsEnabled(), false);
  assert.equal(buildUserInstructionsPart(), null);
  setUserInstructionsEnabled(true);
  assert.ok(buildUserInstructionsPart());
});

test("only spaces: treated as empty", () => {
  window.localStorage.clear();
  setUserInstructions("   \n  ");
  assert.equal(buildUserInstructionsPart(), null);
});

test("size limit: text is truncated when saved and when assembled", () => {
  window.localStorage.clear();
  setUserInstructions("a".repeat(USER_INSTRUCTIONS_MAX_LENGTH + 500));
  assert.equal(getUserInstructions().length, USER_INSTRUCTIONS_MAX_LENGTH);
  const part = buildUserInstructionsPart("b".repeat(USER_INSTRUCTIONS_MAX_LENGTH + 10), true);
  assert.ok(part.text.endsWith("b".repeat(USER_INSTRUCTIONS_MAX_LENGTH)));
});

test("withUserInstructions appends at the end and does not change the app rules", () => {
  const appParts = [{ text: "regras do app" }, { text: "skill ativa" }];
  const part = buildUserInstructionsPart(RULE, true);
  const merged = withUserInstructions(appParts, part);
  assert.deepEqual(merged.slice(0, 2), appParts);
  assert.equal(merged[2], part);
  assert.equal(appParts.length, 2, "não altera a lista original");
});

test("withUserInstructions with no part returns the app rules unchanged", () => {
  const appParts = [{ text: "regras do app" }];
  assert.deepEqual(withUserInstructions(appParts, null), appParts);
});

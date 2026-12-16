// Testes das Instruções personalizadas: armazenamento, ligado/desligado, vazio e limite de tamanho.
// Usa um localStorage em memória; nenhum teste toca o navegador real.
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

test("sem nada salvo: vazio e ligado por padrão", () => {
  window.localStorage.clear();
  assert.equal(getUserInstructions(), "");
  assert.equal(isUserInstructionsEnabled(), true);
  assert.equal(buildUserInstructionsPart(), null);
});

test("texto salvo vira parte de sistema, com a regra do usuário", () => {
  window.localStorage.clear();
  setUserInstructions(RULE);
  const part = buildUserInstructionsPart();
  assert.ok(part);
  assert.ok(part.text.includes(RULE));
  assert.ok(part.text.startsWith("Instruções personalizadas do usuário"));
});

test("desligado: não gera parte, mesmo com texto salvo", () => {
  window.localStorage.clear();
  setUserInstructions(RULE);
  setUserInstructionsEnabled(false);
  assert.equal(isUserInstructionsEnabled(), false);
  assert.equal(buildUserInstructionsPart(), null);
  setUserInstructionsEnabled(true);
  assert.ok(buildUserInstructionsPart());
});

test("só espaços: tratado como vazio", () => {
  window.localStorage.clear();
  setUserInstructions("   \n  ");
  assert.equal(buildUserInstructionsPart(), null);
});

test("limite de tamanho: texto é cortado ao salvar e ao montar", () => {
  window.localStorage.clear();
  setUserInstructions("a".repeat(USER_INSTRUCTIONS_MAX_LENGTH + 500));
  assert.equal(getUserInstructions().length, USER_INSTRUCTIONS_MAX_LENGTH);
  const part = buildUserInstructionsPart("b".repeat(USER_INSTRUCTIONS_MAX_LENGTH + 10), true);
  assert.ok(part.text.endsWith("b".repeat(USER_INSTRUCTIONS_MAX_LENGTH)));
});

test("withUserInstructions acrescenta ao fim e não muda as regras do app", () => {
  const appParts = [{ text: "regras do app" }, { text: "skill ativa" }];
  const part = buildUserInstructionsPart(RULE, true);
  const merged = withUserInstructions(appParts, part);
  assert.deepEqual(merged.slice(0, 2), appParts);
  assert.equal(merged[2], part);
  assert.equal(appParts.length, 2, "não altera a lista original");
});

test("withUserInstructions sem parte devolve as regras do app intactas", () => {
  const appParts = [{ text: "regras do app" }];
  assert.deepEqual(withUserInstructions(appParts, null), appParts);
});

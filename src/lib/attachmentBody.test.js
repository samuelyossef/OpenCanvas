import { test } from "node:test";
import assert from "node:assert/strict";
import { attachmentBody, questionTerms } from "./attachmentBody.js";

const filler = (n) => `Parágrafo de enchimento ${n} sobre rotinas de inventário e conferência de caixas.\n`;

function longText() {
  let text = "";
  for (let i = 1; text.length < 30000; i += 1) text += filler(i);
  return text + "No projeto Âmbar, o cofre de documentos fica guardado no armário azul do depósito três.\n";
}

test("short text goes whole", () => {
  const r = attachmentBody("texto curto", "qualquer coisa", 24000);
  assert.deepEqual(r, { body: "texto curto", truncated: false, total: 11 });
});

test("long text keeps the end when the question matches it", () => {
  const text = longText();
  const r = attachmentBody(text, "Em que lugar do depósito fica guardado o cofre do projeto Âmbar?", 24000);
  assert.equal(r.truncated, true);
  assert.equal(r.total, text.length);
  assert.ok(r.body.length <= 24000, `body too long: ${r.body.length}`);
  assert.match(r.body, /armário azul do depósito três/);
});

test("the first window always goes in, even with no matching words", () => {
  const text = longText();
  const r = attachmentBody(text, "", 24000);
  assert.ok(r.body.startsWith(text.slice(0, 200)));
  assert.ok(r.body.length <= 24000);
});

test("with no matching words, the body still fills the limit from the start", () => {
  const text = longText().repeat(6);
  for (const question of ["", "resuma", "Qual o total de vendas da região Sul em março?"]) {
    const r = attachmentBody(text, question, 24000);
    assert.ok(r.body.length > 20000, `only ${r.body.length} chars sent for "${question}"`);
    assert.ok(r.body.length <= 24000, `body too long: ${r.body.length}`);
    assert.ok(r.body.startsWith(text.slice(0, 200)));
  }
});

test("left-out parts are marked and reading order is kept", () => {
  const text = longText();
  const r = attachmentBody(text, "cofre Âmbar", 24000);
  assert.match(r.body, /\[…\]/);
  assert.ok(r.body.indexOf("Parágrafo de enchimento 1 ") < r.body.indexOf("armário azul"));
});

test("question terms drop short and common words, without accents", () => {
  assert.deepEqual(questionTerms("Qual é o cofre do Âmbar?").sort(), ["ambar", "cofre"]);
});

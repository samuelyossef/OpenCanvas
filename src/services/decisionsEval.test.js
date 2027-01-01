import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AGENT_SKILLS } from "../config/agents.js";
import { bestThreshold, EVAL_QUESTIONS, localRaw, readRouting, score, timing } from "./decisionsEval.js";

const { cases } = JSON.parse(readFileSync(new URL("../../evals/decisions-cases.json", import.meta.url), "utf8"));
const question = (id) => EVAL_QUESTIONS.find((q) => q.id === id);
const answers = (web, confidence = 0.9) => ({
  intent: { type: "choice", choice: "image", confidence },
  skill: { type: "choice", choice: "data_analyst", confidence },
  complexity: { type: "score", score: 1.6 },
  needs_live_web: { type: "noul", noul: web },
  open_in_canvas: { type: "refusal" },
});

test("o arquivo tem 30 casos por idioma, com rótulos válidos e ajuste separado da conferência", () => {
  const skills = new Set([...AGENT_SKILLS.map((s) => s.id), "none"]);
  assert.equal(new Set(cases.map((c) => c.id)).size, cases.length);
  for (const lang of ["pt", "en", "es"]) {
    const group = cases.filter((c) => c.lang === lang);
    assert.equal(group.length, 30, lang);
    assert.equal(group.filter((c) => c.split === "check").length, 10, lang);
  }
  for (const c of cases) {
    assert.ok(c.text.trim(), c.id);
    assert.ok(["tune", "check"].includes(c.split), c.id);
    assert.ok(["chat", "document", "image"].includes(c.intent), c.id);
    assert.ok(skills.has(c.skill), `${c.id}: ${c.skill}`);
    assert.ok([0, 1, 2, 3].includes(c.complexity), c.id);
    assert.equal(typeof c.web, "boolean", c.id);
    assert.equal(typeof c.canvas, "boolean", c.id);
  }
});

test("pontua cada pergunta no limiar pedido, e recusa conta como sem resposta", () => {
  const cs = [{ id: "a", intent: "image", skill: "pdf_viewer", complexity: 2, web: true, canvas: true }];
  const raws = { a: readRouting(answers(0.7)) };
  const right = (id, threshold, offered) => score(question(id), cs, raws, threshold, offered);
  assert.deepEqual(right("intent"), { right: 1, total: 1, unanswered: 0 });
  assert.equal(right("image", 0.78).right, 1);
  assert.equal(right("image", 0.95).right, 0);
  assert.equal(right("complexity").right, 1); // 1.6 rounds to 2
  assert.equal(right("web", 0.72).right, 0);
  assert.equal(right("web", 0.6).right, 1);
  assert.deepEqual(right("canvas", 0.68), { right: 0, total: 1, unanswered: 1 });
  // A label the model was not offered counts as "none".
  assert.equal(right("skill", 0.6, ["data_analyst"]).right, 0);
  assert.equal(right("skill", 0.95, ["data_analyst"]).right, 1);
});

test("o melhor limiar separa os casos de ajuste, e empate fica no mais perto do atual", () => {
  const cs = [
    { id: "yes", web: true },
    { id: "no", web: false },
  ];
  const raws = { yes: readRouting(answers(0.5)), no: readRouting(answers(0.3)) };
  assert.equal(bestThreshold(question("web"), cs, raws), 0.5);
  assert.equal(bestThreshold(question("web"), cs, { yes: readRouting(answers(0.9)), no: readRouting(answers(0.3)) }), 0.72);
});

test("regra local: imagem, documento, skill e canvas saem só do pedido, e não há busca automática", () => {
  const image = localRaw({ text: "Gere uma imagem de um farol ao entardecer" });
  assert.equal(image.intent.value, "image");
  const report = localRaw({ text: "Escreva um relatório sobre reuniões" });
  assert.equal(report.intent.value, "document");
  assert.equal(report.canvas, 1);
  assert.equal(report.web, 0);
  assert.equal(report.complexity, null);
  assert.equal(localRaw({ text: "Oi, tudo bem?" }).skill.value, "none");
  assert.equal(localRaw({ text: "Qual o total?", files: ["vendas.csv"] }).skill.value, "data_analyst");
});

test("mediana e p95 do tempo", () => {
  assert.deepEqual(timing([300, 100, 200, 400]), { median: 250, p95: 400 });
  assert.deepEqual(timing([]), { median: null, p95: null });
});

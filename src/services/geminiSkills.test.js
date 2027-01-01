import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  },
};

const { callGeminiTextAPI, DECISION_QUESTIONS } = await import("./gemini.js");
const { AGENT_SKILLS } = await import("../config/agents.js");
const { CHART_NOT_ALLOWED_RULE } = await import("../lib/chartIntent.js");

const realFetch = globalThis.fetch;
let bodies = [];

beforeEach(() => {
  store.clear();
  window.localStorage.setItem("espaco-branco:gemini-api-key", "AIza-test-key-1234567890");
  bodies = [];
  globalThis.fetch = async (_url, init = {}) => {
    bodies.push(JSON.parse(init.body));
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }) };
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

const system = () => JSON.stringify(bodies[0].systemInstruction);

test("the SKILL.md of the chosen skill goes to the model, with no task word in the message", async () => {
  const result = await callGeminiTextAPI({ prompt: "revise este texto", promptNote: CHART_NOT_ALLOWED_RULE });
  assert.equal(result.activeSkill.id, "proofreading");
  assert.match(system(), /proofreading\/SKILL\.md/);
  assert.match(system(), /name: proofreading/);
});

test("the chart note of the app neither picks a skill nor turns reasoning on", async () => {
  const result = await callGeminiTextAPI({ prompt: "Oi, tudo bem?", promptNote: CHART_NOT_ALLOWED_RULE });
  assert.equal(result.activeSkill, null);
  assert.equal(bodies[0].generationConfig.thinkingConfig.thinkingLevel, "MINIMAL");
  assert.match(JSON.stringify(bodies[0].contents), /Gráfico não solicitado/);
});

test("text the app adds to the message (document passages, sheet cells) does not pick the skill", async () => {
  const prompt = "e qual é o prazo?\n\nTrechos dos documentos anexados antes:\no contrato de manutenção e o gráfico do balancete";
  assert.equal((await callGeminiTextAPI({ prompt, skillPrompt: "e qual é o prazo?" })).activeSkill, null);
  assert.match(JSON.stringify(bodies[0].contents), /contrato de manutenção/);
});

test("an Excel file gets the data skill and the Python sandbox, like a CSV", async () => {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["mes", "valor"], ["jan", 10], ["fev", 20]]), "Vendas");
  const file = new File([XLSX.write(book, { type: "array", bookType: "xlsx" })], "vendas.xlsx");
  const result = await callGeminiTextAPI({ prompt: "qual mês vendeu mais?", files: [file] });
  assert.equal(result.activeSkill.id, "data_analyst");
  assert.ok(bodies[0].tools.some((tool) => tool.code_execution));
});

test("two attached documents and a comparison load the comparison skill", async () => {
  const files = [new File(["prazo 30 dias"], "a.txt"), new File(["prazo 60 dias"], "b.txt")];
  const result = await callGeminiTextAPI({ prompt: "o que mudou?", files });
  assert.equal(result.activeSkill.id, "document_comparison");
});

test("a comparison or deep analysis that only the attachments reveal runs with reasoning", async () => {
  const thinking = () => bodies.at(-1).generationConfig.thinkingConfig.thinkingLevel;
  const csv = () => new File(["mes,valor\njan,10\nfev,20\n"], "vendas.csv", { type: "text/csv" });
  await callGeminiTextAPI({ prompt: "o que mudou?", files: [new File(["30 dias"], "a.txt"), new File(["60 dias"], "b.txt")] });
  assert.notEqual(thinking(), "MINIMAL");
  const deep = await callGeminiTextAPI({ prompt: "procure anomalias", files: [csv()] });
  assert.equal(deep.activeSkill.id, "deep_data_analysis");
  assert.notEqual(thinking(), "MINIMAL");
  const simple = await callGeminiTextAPI({ prompt: "qual mês vendeu mais?", files: [csv()] });
  assert.equal(simple.activeSkill.id, "data_analyst");
  assert.equal(thinking(), "MINIMAL");
});

test("in the Canvas, the skill does not replace the reply format", async () => {
  await callGeminiTextAPI({ prompt: "revise este texto", systemInstruction: "Responda em JSON." });
  assert.match(system(), /O formato de resposta pedido acima continua valendo/);
  bodies = [];
  await callGeminiTextAPI({ prompt: "revise este texto" });
  assert.doesNotMatch(system(), /O formato de resposta pedido acima continua valendo/);
});

test("the decision model is offered every skill, each with a short English description", () => {
  const offered = Object.keys(DECISION_QUESTIONS.skill.criteria).filter((id) => id !== "none");
  assert.deepEqual(offered, AGENT_SKILLS.map((skill) => skill.id));
  for (const skill of AGENT_SKILLS) {
    assert.match(skill.route ?? "", /^[\x20-\x7e]{20,160}$/, skill.id);
  }
});

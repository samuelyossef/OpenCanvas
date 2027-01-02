import { test } from "node:test";
import assert from "node:assert/strict";
import { runDeepResearch } from "./deepResearch.js";
import { createPlan, serializePlan } from "../lib/deepResearchPlan.js";

const finding = (key, text) => ({ key, label: key, text });

function fakeDeps(overrides = {}) {
  const calls = { planner: 0, worker: 0, synth: 0, coverage: 0, simple: 0 };
  const deps = {
    decide: async () => "compare",
    answerSimple: async () => {
      calls.simple += 1;
      return { text: "resposta direta [1]", sources: [] };
    },
    planner: async () => {
      calls.planner += 1;
      return '{"subquestions": ["sub a", "sub b"]}';
    },
    worker: async ({ subquestion }) => {
      calls.worker += 1;
      return { findings: [finding(`https://x.com/${subquestion}`, `achado de ${subquestion}`)] };
    },
    checkCoverage: async () => {
      calls.coverage += 1;
      return [];
    },
    synthesize: async ({ findings }) => {
      calls.synth += 1;
      const first = findings[0]?.n ?? 1;
      return `Relatório [${first}] com dado inventado [99].`;
    },
    ...overrides,
  };
  return { deps, calls };
}

test("pergunta simples faz uma chamada e não cria plano", async () => {
  const { deps, calls } = fakeDeps({ decide: async () => "simple" });
  const result = await runDeepResearch({ question: "Quem é X?", deps });
  assert.equal(result.mode, "simple");
  assert.equal(calls.simple, 1);
  assert.equal(calls.planner, 0);
  assert.equal(result.plan, null);
});

test("comparação roda planejador, trabalhadores e síntese, com fontes validadas", async () => {
  const { deps, calls } = fakeDeps();
  const events = [];
  const result = await runDeepResearch({ question: "A vs B", deps, onEvent: (e) => events.push(e.type) });
  assert.equal(calls.planner, 1);
  assert.equal(calls.worker, 2);
  assert.equal(calls.synth, 1);
  assert.equal(result.text, "Relatório [1] com dado inventado.");
  assert.deepEqual(result.invalid, [99]);
  assert.equal(result.sources.length, 1);
  assert.ok(events.includes("plan") && events.includes("synthesis"));
});

test("falha de um trabalhador não derruba o relatório e é refeita uma vez na rodada extra", async () => {
  let n = 0;
  const { deps, calls } = fakeDeps({
    worker: async ({ subquestion }) => {
      n += 1;
      calls.worker += 1;
      if (n === 1) throw new Error("rede caiu");
      return { findings: [finding(`k${n}`, subquestion)] };
    },
  });
  const result = await runDeepResearch({ question: "A vs B", deps });
  // Primeira tentativa falhou; a rodada extra refaz essa subpergunta e ela passa.
  assert.equal(calls.worker, 3);
  assert.deepEqual(result.plan.subquestions.map((q) => q.status), ["done", "done"]);
  assert.ok(result.text.length > 0);
});

test("cancelar durante os trabalhadores lança AbortError", async () => {
  const controller = new AbortController();
  const { deps } = fakeDeps({
    worker: async () => {
      controller.abort();
      return { findings: [] };
    },
  });
  await assert.rejects(runDeepResearch({ question: "A vs B", deps, signal: controller.signal }), { name: "AbortError" });
});

test("modo amplo pede aprovação e para se o usuário recusar", async () => {
  const { deps, calls } = fakeDeps({ decide: async () => "broad" });
  const result = await runDeepResearch({ question: "amplo", deps, approve: async () => false });
  assert.equal(result.cancelled, true);
  assert.equal(calls.worker, 0);
  assert.equal(calls.synth, 0);
});

test("retomada roda só as subperguntas pendentes", async () => {
  const saved = createPlan({ question: "A vs B", mode: "compare", subquestions: ["sub a", "sub b"] });
  saved.subquestions[0] = { ...saved.subquestions[0], status: "done", findings: [finding("k1", "antigo")] };
  saved.usage = { generative: 2, extraRoundUsed: false };
  const { deps, calls } = fakeDeps();
  const result = await runDeepResearch({ question: "A vs B", deps, resume: serializePlan(saved) });
  assert.equal(calls.planner, 0);
  assert.equal(calls.worker, 1);
  assert.equal(result.plan.subquestions.every((q) => q.status === "done"), true);
});

test("o router que falha cai no modo simples", async () => {
  const { deps, calls } = fakeDeps({ decide: async () => { throw new Error("401"); } });
  const result = await runDeepResearch({ question: "x", deps });
  assert.equal(result.mode, "simple");
  assert.equal(calls.simple, 1);
});

test("Reflexion: citação inválida gera uma revisão, e a revisão só é aceita se tiver menos inválidas", async () => {
  let revisions = 0;
  const { deps } = fakeDeps({
    decide: async () => "compare",
    synthesize: async () => "Afirmação [9] sem fonte.",
    revise: async () => { revisions += 1; return "Afirmação [1] com fonte."; },
  });
  const result = await runDeepResearch({ question: "q", deps, mode: "compare" });
  assert.equal(revisions, 1);
  assert.deepEqual(result.invalid, []);
  assert.match(result.text, /\[1\]/);
});

test("Reflexion: sem citação inválida não há revisão", async () => {
  let revisions = 0;
  const { deps } = fakeDeps({
    decide: async () => "compare",
    synthesize: async () => "Afirmação sem colchetes.",
    revise: async () => { revisions += 1; return "x"; },
  });
  await runDeepResearch({ question: "q", deps, mode: "compare" });
  assert.equal(revisions, 0);
});

test("Reflexion: a revisão piorada é descartada", async () => {
  const { deps } = fakeDeps({
    decide: async () => "compare",
    synthesize: async () => "Afirmação [9] sem fonte.",
    revise: async () => "Outra afirmação [8] e [7].",
  });
  const result = await runDeepResearch({ question: "q", deps, mode: "compare" });
  assert.deepEqual(result.invalid, [9]);
});


test("cobertura é checada mesmo quando todas as buscas terminam, e a refeita soma achados", async () => {
  const { deps, calls } = fakeDeps({
    worker: async ({ subquestion }) => {
      calls.worker += 1;
      return { findings: [finding(`k${calls.worker}`, `${subquestion} ${calls.worker}`)] };
    },
    checkCoverage: async () => { calls.coverage += 1; return ["q2"]; },
  });
  const result = await runDeepResearch({ question: "A vs B", deps });
  assert.equal(calls.coverage, 1);
  assert.equal(calls.worker, 3);
  assert.deepEqual(result.plan.subquestions[1].findings.map((f) => f.key), ["k3", "k2"]);
});

test("se a busca refeita falha, os achados anteriores continuam no relatório", async () => {
  let seen;
  const { deps, calls } = fakeDeps({
    worker: async ({ subquestion }) => {
      calls.worker += 1;
      if (calls.worker > 2) throw new Error("rede caiu");
      return { findings: [finding(subquestion, subquestion)] };
    },
    checkCoverage: async () => ["q2"],
    synthesize: async ({ findings }) => { seen = findings.map((f) => f.label); return "Relatório [1]."; },
  });
  const result = await runDeepResearch({ question: "A vs B", deps });
  assert.equal(calls.worker, 3);
  assert.deepEqual(seen, ["sub a", "sub b"]);
  assert.equal(result.plan.subquestions[1].status, "done");
});

test("retomar refaz a subpergunta que falhou, mesmo com o teto da rodada anterior gasto, e mais de uma vez", async () => {
  const saved = createPlan({ question: "A vs B", mode: "compare", subquestions: ["sub a", "sub b"] });
  saved.subquestions[0] = { ...saved.subquestions[0], status: "done", findings: [finding("k1", "antigo")] };
  saved.subquestions[1] = { ...saved.subquestions[1], status: "failed" };
  saved.usage = { generative: 7, extraRoundUsed: true };

  const offline = fakeDeps({ worker: async () => { throw new Error("rede caiu"); } });
  const first = await runDeepResearch({ question: "A vs B", deps: offline.deps, resume: saved });
  assert.equal(first.plan.subquestions[1].status, "failed");

  const { deps, calls } = fakeDeps();
  const second = await runDeepResearch({ question: "A vs B", deps, resume: first.plan });
  assert.equal(calls.planner, 0);
  assert.equal(calls.worker, 1);
  assert.deepEqual(second.plan.subquestions.map((q) => q.status), ["done", "done"]);
});

test("nenhum achado: não escreve relatório, diz o motivo e devolve o plano para retomar", async () => {
  for (const [worker, reason] of [
    [async () => { throw new Error("rede caiu"); }, "rede caiu"],
    [async () => ({ findings: [finding("https://x.com", "  ")] }), ""],
    [async () => ({ findings: [finding("sem-fonte:x", "resposta de memória")] }), ""],
  ]) {
    const { deps, calls } = fakeDeps({ worker });
    const result = await runDeepResearch({ question: "A vs B", deps });
    assert.equal(calls.synth, 0);
    assert.equal(result.noEvidence, true);
    assert.equal(result.reason, reason);
    assert.deepEqual(result.plan.subquestions.map((q) => q.status), ["failed", "failed"]);
  }
});

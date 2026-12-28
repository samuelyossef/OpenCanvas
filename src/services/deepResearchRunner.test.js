import { test } from "node:test";
import assert from "node:assert/strict";
import { createResearchDeps, modeFromComplexity, plannerPrompt, runResearchForChat, stripCitationMarkers, synthesisPrompt, toAppSources, workerPrompt } from "./deepResearchRunner.js";

test("nota de complexidade do Decisions vira modo de pesquisa", () => {
  assert.equal(modeFromComplexity(0), "simple");
  assert.equal(modeFromComplexity(1), "simple");
  assert.equal(modeFromComplexity(2), "compare");
  assert.equal(modeFromComplexity(3), "broad");
  assert.equal(modeFromComplexity(undefined), "simple");
});

test("marcadores [n] do trabalhador são removidos do resumo", () => {
  assert.equal(stripCitationMarkers("O prazo é 30 dias [1] e a multa [2]."), "O prazo é 30 dias e a multa.");
});

test("fontes do chat mantêm o formato que a interface já lê", () => {
  assert.deepEqual(toAppSources([{ n: 1, key: "https://a.com", label: "A", url: "https://a.com", domain: "a.com" }]), [
    { index: 1, uri: "https://a.com", title: "A", domain: "a.com", excerpt: null },
  ]);
});

test("sem Decisions, a pesquisa segue no modo comparação", async () => {
  const deps = createResearchDeps({ callText: async () => ({ text: "x" }), callDecisions: async () => null });
  assert.equal(await deps.decide({ question: "q" }), "compare");
  const failing = createResearchDeps({ callText: async () => ({ text: "x" }), callDecisions: async () => { throw new Error("rede"); } });
  assert.equal(await failing.decide({ question: "q" }), "compare");
});

test("trabalhador sem fonte web vira achado sem link", async () => {
  const deps = createResearchDeps({ callText: async () => ({ text: "Resposta [1].", sources: [] }), callDecisions: async () => null });
  const { findings } = await deps.worker({ subquestion: "algo" });
  assert.equal(findings.length, 1);
  assert.equal(findings[0].label, "Sem fonte web");
  assert.equal(findings[0].text, "Resposta.");
});

test("trabalhador com fontes gera um achado por fonte, com o mesmo resumo", async () => {
  const sources = [
    { index: 1, uri: "https://a.com/1", title: "A" },
    { index: 2, uri: "https://b.com/2", title: "B" },
  ];
  const deps = createResearchDeps({ callText: async () => ({ text: "Fato [1] e [2].", sources }), callDecisions: async () => null });
  const { findings } = await deps.worker({ subquestion: "algo" });
  assert.deepEqual(findings.map((f) => f.key), ["https://a.com/1", "https://b.com/2"]);
  assert.equal(findings[1].text, "Fato e.");
});

test("a pesquisa do chat devolve texto, fontes e modo, sem o detalhe interno", async () => {
  const seen = [];
  const callText = async ({ prompt, search }) => {
    seen.push({ search, prompt: prompt.slice(0, 20) });
    if (prompt.startsWith("Quebre")) return { text: '{"subquestions": ["sub um"]}' };
    if (search) return { text: "Achado [1].", sources: [{ index: 1, uri: "https://a.com", title: "A", domain: "a.com" }] };
    return { text: "Relatório [1]." };
  };
  const result = await runResearchForChat({
    question: "compare X e Y",
    callText,
    callDecisions: async () => ({ complexityScore: 2 }),
  });
  assert.equal(result.researchMode, "compare");
  assert.equal(result.text, "Relatório [1].");
  assert.equal(result.sources[0].uri, "https://a.com");
  assert.equal(seen.filter((s) => s.search).length, 1);
});

test("pedidos da pesquisa seguem o idioma da pergunta, não um idioma fixo", () => {
  const question = "What changed in solid-state batteries?";
  assert.match(workerPrompt({ subquestion: "sub", question }), /mesmo idioma da pergunta original/);
  assert.doesNotMatch(plannerPrompt({ question, mode: "broad" }), /português/);
  assert.doesNotMatch(synthesisPrompt({ question, findings: [] }), /em português/);
});

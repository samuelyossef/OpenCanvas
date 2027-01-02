import { test } from "node:test";
import assert from "node:assert/strict";
import { createResearchDeps, localModeFor, modeFromComplexity, passagesBySource, plannerPrompt, runResearchForChat, stripCitationMarkers, synthesisPrompt, toAppSources, workerPrompt } from "./deepResearchRunner.js";
import { buildDocumentIndex } from "../lib/ragDocuments.js";
import { t } from "../i18n/index.js";

test("nota de complexidade do Decisions vira modo de pesquisa", () => {
  assert.equal(modeFromComplexity(0), "simple");
  assert.equal(modeFromComplexity(1), "simple");
  assert.equal(modeFromComplexity(2), "compare");
  assert.equal(modeFromComplexity(3), "broad");
  assert.equal(modeFromComplexity(undefined), "simple");
});

test("nota decimal do Decisions vai para o modo mais próximo", () => {
  const expected = [[1.3, "simple"], [1.49, "simple"], [1.5, "compare"], [1.84, "compare"], [2.01, "compare"], [2.49, "compare"], [2.5, "broad"]];
  for (const [score, mode] of expected) assert.equal(modeFromComplexity(score), mode, `nota ${score}`);
});

test("marcadores [n] do trabalhador são removidos do resumo", () => {
  assert.equal(stripCitationMarkers("O prazo é 30 dias [1] e a multa [2]."), "O prazo é 30 dias e a multa.");
});

test("fontes do chat mantêm o formato que a interface já lê", () => {
  assert.deepEqual(toAppSources([{ n: 1, key: "https://a.com", label: "A", url: "https://a.com", domain: "a.com" }]), [
    { index: 1, uri: "https://a.com", title: "A", domain: "a.com", excerpt: null },
  ]);
});

test("sem Decisions, pergunta simples fica simples e pesquisa pede comparação", async () => {
  const deps = createResearchDeps({ callText: async () => ({ text: "x" }), callDecisions: async () => null });
  assert.equal(await deps.decide({ question: "Qual é a capital da Austrália?" }), "simple");
  assert.equal(await deps.decide({ question: "Compare PostgreSQL e MySQL para leituras simultâneas." }), "compare");
  const failing = createResearchDeps({ callText: async () => ({ text: "x" }), callDecisions: async () => { throw new Error("rede"); } });
  assert.equal(await failing.decide({ question: "O que significa a sigla PDF?" }), "simple");
  assert.equal(await failing.decide({ question: "Quais são as principais tendências de IA em pequenos negócios?" }), "compare");
});

test("com Decisions, a complexidade manda", async () => {
  const deps = createResearchDeps({ callText: async () => ({ text: "x" }), callDecisions: async () => ({ complexityScore: 3 }) });
  assert.equal(await deps.decide({ question: "Capital da Austrália?" }), "broad");
});

test("Decisions sem nota de complexidade: vale a regra local", async () => {
  const deps = createResearchDeps({ callText: async () => ({ text: "x" }), callDecisions: async () => ({ intent: "chat" }) });
  assert.equal(await deps.decide({ question: "Compare PostgreSQL e MySQL para leituras simultâneas." }), "compare");
});

test("localModeFor: pergunta longa vai para comparação", () => {
  assert.equal(localModeFor("palavra ".repeat(30)), "compare");
  assert.equal(localModeFor("Quanto é dois mais dois?"), "simple");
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

test("cada fonte leva só as frases que a citam", async () => {
  const sources = [
    { index: 1, uri: "https://a.com/1", title: "A" },
    { index: 2, uri: "https://b.com/2", title: "B" },
  ];
  const text = "O prazo é 30 dias [1]. A multa é 2% [2]. Os dois valem para contratos novos [1][2].";
  const deps = createResearchDeps({ callText: async () => ({ text, sources }), callDecisions: async () => null });
  const { findings } = await deps.worker({ subquestion: "algo" });
  assert.equal(findings[0].text, "O prazo é 30 dias. Os dois valem para contratos novos.");
  assert.equal(findings[1].text, "A multa é 2%. Os dois valem para contratos novos.");
});

test("fonte sem frase citada usa o trecho da própria fonte, e o resumo entra uma única vez", async () => {
  const sources = [
    { index: 1, uri: "https://a.com/1", title: "A" },
    { index: 2, uri: "https://b.com/2", title: "B", excerpt: "Trecho da fonte B." },
    { index: 3, uri: "https://c.com/3", title: "C" },
  ];
  const deps = createResearchDeps({ callText: async () => ({ text: "Resposta geral.", sources }), callDecisions: async () => null });
  const { findings } = await deps.worker({ subquestion: "algo" });
  assert.deepEqual(findings.map((f) => [f.key, f.text]), [
    ["https://a.com/1", "Resposta geral."],
    ["https://b.com/2", "Trecho da fonte B."],
  ]);
});

test("passagesBySource junta frases de um marcador só após o ponto", () => {
  const passages = passagesBySource("Fato um [1]. Fato dois [2]. Fato três [1].");
  assert.equal(passages.get(1), "Fato um. Fato três.");
  assert.equal(passages.get(2), "Fato dois.");
});

test("pedidos da pesquisa seguem o idioma da pergunta, não um idioma fixo", () => {
  const question = "What changed in solid-state batteries?";
  assert.match(workerPrompt({ subquestion: "sub", question }), /mesmo idioma da pergunta original/);
  assert.doesNotMatch(plannerPrompt({ question, mode: "broad" }), /português/);
  assert.doesNotMatch(synthesisPrompt({ question, findings: [] }), /em português/);
});

test("o planejador sabe quais documentos estão anexados, só quando há algum", () => {
  const question = "Qual a multa?";
  assert.doesNotMatch(plannerPrompt({ question, mode: "broad" }), /Documentos anexados/);
  assert.match(plannerPrompt({ question, mode: "broad", documents: ["contrato.pdf"] }), /Documentos anexados pelo usuário.*contrato\.pdf/);
});

test("resposta simples recebe os trechos do documento com a regra de citação", async () => {
  const documentIndex = await buildDocumentIndex([
    { source: { fileName: "contrato.pdf", page: 2 }, origin: "text", lines: [{ text: "Multa por atraso de 10% ao mês" }] },
  ]);
  let sent = "";
  const deps = createResearchDeps({
    callText: async ({ prompt }) => {
      sent = prompt;
      return { text: "Resposta.", sources: [] };
    },
    callDecisions: async () => null,
    documentIndex,
  });
  await deps.answerSimple({ question: "Qual a multa por atraso?" });
  assert.match(sent, /^Qual a multa por atraso\?/);
  assert.match(sent, /Trechos do documento anexado/);
  assert.match(sent, /"contrato\.pdf", página 2\]\nMulta por atraso/);
  assert.match(sent, /\[Fonte: "nome do arquivo", página N\]/);
});

test("planejador, buscas e síntese informam seu papel ao modelo; resposta simples não", async () => {
  const roles = [];
  const deps = createResearchDeps({
    callText: async ({ researchRole }) => {
      roles.push(researchRole ?? null);
      return { text: "Fato [1].", sources: [{ index: 1, uri: "https://a.com/1", title: "A" }] };
    },
    callDecisions: async () => null,
  });
  await deps.planner({ question: "Pergunta", mode: "compare" });
  await deps.worker({ subquestion: "Sub", question: "Pergunta" });
  await deps.synthesize({ question: "Pergunta", findings: [] });
  await deps.answerSimple({ question: "Pergunta simples" });
  assert.deepEqual(roles, ["planner", "worker", "synthesis", null]);
});

test("resposta simples sem documento segue só com a pergunta", async () => {
  let sent = "";
  const deps = createResearchDeps({
    callText: async ({ prompt }) => {
      sent = prompt;
      return { text: "Resposta.", sources: [] };
    },
    callDecisions: async () => null,
  });
  await deps.answerSimple({ question: "Qual a capital da França?" });
  assert.equal(sent, "Qual a capital da França?");
});

test("pesquisa pausada devolve o plano para o cartão do chat, sem texto de resposta", async () => {
  const callText = async () => {
    return { text: '{"subquestions": ["sub um", "sub dois"]}' };
  };
  const result = await runResearchForChat({
    question: "pesquisa ampla sobre X",
    callText,
    callDecisions: async () => ({ complexityScore: 3 }),
    approve: async () => false,
  });
  assert.equal(result.cancelled, true);
  assert.equal(result.plan.mode, "broad");
  assert.ok(result.plan.subquestions.length >= 1);
});

test("trabalhador: documento que responde dispensa a busca web e a chamada ao modelo", async () => {
  const { buildDocumentIndex } = await import("../lib/ragDocuments.js");
  const documentIndex = await buildDocumentIndex([
    { source: { fileName: "contrato.pdf", page: 2 }, origin: "ocr", lines: [{ text: "Multa por atraso de 10% ao mês", score: 0.9 }] },
  ]);
  let calls = 0;
  const deps = createResearchDeps({ callText: async () => { calls += 1; return { text: "x" }; }, callDecisions: async () => null, documentIndex });
  const { findings } = await deps.worker({ subquestion: "Qual a multa por atraso?", question: "Qual a multa por atraso?" });
  assert.equal(calls, 0);
  assert.ok(findings.length > 0);
  assert.match(findings[0].label, /contrato\.pdf/);
});

const penaltyDocument = () =>
  buildDocumentIndex([{ source: { fileName: "contrato.pdf", page: 1 }, origin: "ocr", lines: [{ text: "Multa por atraso de 10% ao mês", score: 0.9 }] }]);

async function workerWith(documentsAlone) {
  let calls = 0;
  const deps = createResearchDeps({
    callText: async () => { calls += 1; return { text: "x" }; },
    callDecisions: async () => null,
    documentIndex: await penaltyDocument(),
    documentsAlone,
  });
  await deps.worker({ subquestion: "Qual a multa por atraso?", question: "q" });
  return calls;
}

test("documentos: o Decisions decide se os trechos bastam para dispensar a web", async () => {
  assert.equal(await workerWith(async () => 0.9), 0);
  assert.equal(await workerWith(async () => 0.6), 1, "na dúvida, busca também na web");
});

test("documentos: sem resposta do Decisions vale a regra das palavras", async () => {
  for (const documentsAlone of [async () => null, async () => { throw new Error("rede"); }]) {
    assert.equal(await workerWith(documentsAlone), 0);
  }
});


test("pesquisa sem nenhum achado avisa no chat, com o motivo, em vez de mostrar um relatório", async () => {
  const result = await runResearchForChat({
    question: "compare X e Y",
    callText: async ({ search }) => {
      if (search) throw new Error("rede caiu");
      return { text: '{"subquestions": ["sub um"]}' };
    },
    callDecisions: async () => ({ complexityScore: 2 }),
  });
  assert.equal(result.text, `${t("research.noEvidence")}\n\nrede caiu`);
  assert.deepEqual(result.sources, []);
  assert.equal(result.plan.subquestions[0].status, "failed");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { AGENT_SKILLS, NO_AGENT_SKILLS, agentSkillFiles, pickIntentSkill, resolveChatSkillId } from "./agents.js";

const ids = (prompt, enabled) => pickIntentSkill(prompt, enabled)?.id ?? null;

test("each skill has a unique id, slug and SKILL.md with frontmatter", () => {
  const seen = new Set();
  for (const skill of AGENT_SKILLS) {
    assert.ok(!seen.has(skill.id), `duplicate id ${skill.id}`);
    seen.add(skill.id);
    assert.match(skill.skillMd, /^---\nname: [a-z0-9-]+\ndescription: .+\n---/);
    assert.ok(skill.skillMd.includes(`name: ${skill.slug}`), `slug mismatch in ${skill.id}`);
  }
});

test("intent skills pick the matching skill for common requests", () => {
  assert.equal(ids("faça uma planilha de orçamento mensal"), "spreadsheet_builder");
  assert.equal(ids("escreva uma ata da reunião de ontem"), "formal_document");
  assert.equal(ids("crie uma apresentação sobre energia solar"), "presentation_outline");
  assert.equal(ids("revise este texto, por favor"), "proofreading");
  assert.equal(ids("traduza este parágrafo para o inglês"), "translation");
  assert.equal(ids("faça a conciliação bancária de janeiro"), "finance_accounting");
  assert.equal(ids("monte os lançamentos contábeis do fechamento"), "finance_accounting");
  assert.equal(ids("explique a variação orçamentária do trimestre"), "finance_accounting");
  assert.equal(ids("o que é um fluxo de caixa livre?"), "finance_accounting");
});

test("visual design picks requests about the look of a piece", () => {
  assert.equal(ids("crie a identidade visual de uma cafeteria"), "design_visual");
  assert.equal(ids("monte um cartaz para o evento de sábado"), "design_visual");
  assert.equal(ids("escolha uma paleta de cores para o site"), "design_visual");
  assert.equal(ids("faça um banner para o post do instagram"), "design_visual");
  assert.equal(ids("crie uma apresentação sobre energia solar"), "presentation_outline");
});

test("skill creator picks requests about creating, improving or measuring skills", () => {
  assert.equal(ids("crie uma skill para responder e-mails de cobrança"), "skill_creator");
  assert.equal(ids("melhore esta skill de atendimento"), "skill_creator");
  assert.equal(ids("quero avaliar o desempenho desta skill"), "skill_creator");
  assert.equal(ids("faça um benchmark desta skill"), "skill_creator");
});

test("a skill request that names another skill's topic goes to the creator", () => {
  assert.equal(ids("avalie a skill de planilhas"), "skill_creator");
  assert.equal(ids("faça um benchmark da skill de revisão"), "skill_creator");
  assert.equal(ids("crie uma skill de tradução"), "skill_creator");
  assert.equal(ids("faça uma planilha de orçamento"), "spreadsheet_builder");
});

test("a disabled skill creator falls back to the topic skill", () => {
  assert.equal(ids("avalie a skill de planilhas", { skill_creator: false }), "spreadsheet_builder");
});

test("unified search picks requests that look across several sources", () => {
  assert.equal(ids("busque no meu e-mail o pedido da Acme"), "unified_search");
  assert.equal(ids("procure nos canais do slack o que ficou decidido sobre o preço"), "unified_search");
  assert.equal(ids("o que decidimos sobre a migração do banco?"), "unified_search");
  assert.equal(ids("quem sabe sobre o deploy da API?"), "unified_search");
});

test("a clear search across sources wins over the topic it names", () => {
  assert.equal(ids("busque no drive a planilha de orçamento"), "unified_search");
  assert.equal(ids("procure o contrato no meu e-mail"), "unified_search");
  assert.equal(ids("faça uma planilha de orçamento"), "spreadsheet_builder");
});

test("ordinary messages pick no intent skill", () => {
  assert.equal(ids("qual é a capital da França?"), null);
  assert.equal(ids("responda em inglês, por favor"), null);
  assert.equal(ids(""), null);
  assert.equal(ids(undefined), null);
});

test("pdf viewer picks requests to mark, sign, fill or open a PDF", () => {
  assert.equal(ids("anote os pontos principais deste PDF"), "pdf_viewer");
  assert.equal(ids("preencha o formulário do PDF anexado"), "pdf_viewer");
  assert.equal(ids("assine este PDF"), "pdf_viewer");
  assert.equal(ids("abra o PDF na página 5"), "pdf_viewer");
  assert.equal(ids("destaque as cláusulas de multa no PDF"), "pdf_viewer");
});

test("plain questions about a PDF do not pick the pdf viewer", () => {
  assert.equal(ids("resuma este PDF"), null);
  assert.equal(ids("o que diz a página 3 do PDF?"), null);
  assert.equal(ids("qual o valor total no relatório em PDF?"), null);
});

test("HR skill picks people requests, and an offer letter goes to it before the generic letter", () => {
  assert.equal(ids("escreva uma carta oferta para a candidata da vaga de engenheira"), "hr_people");
  assert.equal(ids("monte um plano de onboarding para a nova contratada"), "hr_people");
  assert.equal(ids("quais são as políticas de férias da empresa?"), "hr_people");
  assert.equal(ids("analise as faixas salariais do nível pleno"), "hr_people");
  assert.equal(ids("calcule o turnover do último trimestre"), "hr_people");
});

test("HR topics that name a spreadsheet or a formal text keep their own skill", () => {
  assert.equal(ids("faça uma planilha de faixas salariais"), "spreadsheet_builder");
  assert.equal(ids("escreva uma ata da reunião da diretoria de ontem"), "formal_document");
  assert.equal(ids("crie uma skill de recursos humanos"), "skill_creator");
});

test("disabled skills are never picked", () => {
  assert.equal(ids("faça uma planilha", { spreadsheet_builder: false }), null);
  assert.equal(ids("faça uma planilha", { spreadsheet_builder: true }), "spreadsheet_builder");
});

test("agentSkillFiles gives a SKILL.md for each skill that is on, from the catalog", () => {
  const files = agentSkillFiles({ translation: false }, "2027-01-01T00:00:00.000Z");
  assert.equal(files["/skills/translation/SKILL.md"], undefined);
  const spreadsheet = files["/skills/spreadsheet-builder/SKILL.md"];
  assert.equal(spreadsheet.mimeType, "text/markdown");
  assert.equal(spreadsheet.created_at, "2027-01-01T00:00:00.000Z");
  assert.ok(spreadsheet.content.startsWith("---\nname: spreadsheet-builder\n"));
  assert.equal(Object.keys(files).length, AGENT_SKILLS.length - 1);
});

test("agentSkillFiles treats a missing switch as on, as the app does", () => {
  assert.equal(Object.keys(agentSkillFiles()).length, AGENT_SKILLS.length);
  assert.equal(Object.keys(agentSkillFiles({ unknown_skill: true })).length, AGENT_SKILLS.length);
});

test("a generic word like 'agente' does not send a spreadsheet request to another skill", () => {
  assert.equal(ids("monte uma planilha de metas para o agente de vendas"), "spreadsheet_builder");
});

test("NO_AGENT_SKILLS turns every skill off, for internal calls", () => {
  assert.equal(ids("faça uma planilha de orçamento", NO_AGENT_SKILLS), null);
  assert.equal(Object.keys(agentSkillFiles(NO_AGENT_SKILLS)).length, 0);
});

test("the HR request goes to the HR skill even when the decision model picks the writing skill", () => {
  const picked = resolveChatSkillId({
    prompt: "Monte um roteiro de entrevista para contratar um analista de RH.",
    decisionSkill: "editorial_writer",
  });
  assert.equal(picked, "hr_people");
});

test("the decision model's choice is used only when no intent skill matches", () => {
  assert.equal(resolveChatSkillId({ prompt: "Como está o tempo hoje?", decisionSkill: "editorial_writer" }), "editorial_writer");
  assert.equal(resolveChatSkillId({ prompt: "Como está o tempo hoje?", decisionSkill: "none" }), null);
});

test("a skill switched off is never chosen, by intent or by the decision model", () => {
  const off = { finance_accounting: false };
  assert.equal(resolveChatSkillId({ prompt: "Como calcular o fluxo de caixa do mês?", enabledSkills: off }), null);
  assert.equal(resolveChatSkillId({ prompt: "Como está o tempo hoje?", decisionSkill: "finance_accounting", enabledSkills: off }), null);
});

test("basic chat, Research and spreadsheets keep their priority", () => {
  assert.equal(resolveChatSkillId({ basic: true, prompt: "Monte uma planilha de orçamento", decisionSkill: "research_agent" }), null);
  assert.equal(resolveChatSkillId({ research: true, prompt: "Monte um roteiro de entrevista para um analista de RH" }), "research_agent");
  assert.equal(resolveChatSkillId({ hasTabularData: true, prompt: "Some a coluna de valores" }), "data_analyst");
  assert.equal(resolveChatSkillId({ prompt: "Use a API do Gemini para gerar imagem" }), "gemini_dev_expert");
});

test("questions about the page of an attached PDF go to the PDF reader", () => {
  const ask = (prompt, hasPdf) => resolveChatSkillId({ prompt, hasPdf });
  assert.equal(ask("Em qual página está o contrato de manutenção?", true), "pdf_viewer");
  assert.equal(ask("o que diz a página 3 do PDF?", true), "pdf_viewer");
  assert.equal(ask("Em qual página está o contrato de manutenção?", false), "formal_document");
  assert.equal(ask("resuma este PDF", true), null);
});

test("document comparison picks requests that compare documents, before the formal document skill", () => {
  assert.equal(ids("compare os dois contratos e liste as divergências"), "document_comparison");
  assert.equal(ids("compare este contrato com a minuta anterior"), "document_comparison");
  assert.equal(ids("quais são as diferenças entre as duas versões do documento?"), "document_comparison");
  assert.equal(ids("compare these two reports"), "document_comparison");
  assert.equal(ids("compare o iPhone com o Galaxy"), null);
  assert.equal(ids("escreva um contrato de aluguel"), "formal_document");
});

test("with two or more documents attached, a comparison needs no document word", () => {
  const ask = (prompt, documentCount) => resolveChatSkillId({ prompt, documentCount, hasPdf: true });
  assert.equal(ask("compare os dois", 2), "document_comparison");
  assert.equal(ask("o que mudou de um para o outro?", 2), "document_comparison");
  assert.equal(ask("compare os dois", 1), null);
  assert.equal(ask("resuma os dois", 2), null);
  assert.equal(resolveChatSkillId({ prompt: "compare as planilhas", documentCount: 2, hasTabularData: true }), "document_comparison");
});

test("deep data analysis picks requests for more than a simple calculation", () => {
  assert.equal(ids("faça uma análise profunda desta planilha"), "deep_data_analysis");
  assert.equal(ids("quero uma análise detalhada dos dados de vendas"), "deep_data_analysis");
  assert.equal(ids("faça uma análise exploratória"), "deep_data_analysis");
  assert.equal(ids("há correlação entre preço e volume?"), "deep_data_analysis");
  assert.equal(ids("faça uma análise profunda deste poema"), null);
  assert.equal(ids("faça uma planilha de orçamento"), "spreadsheet_builder");
});

test("charts skill picks requests to create or read a chart", () => {
  assert.equal(ids("faça um gráfico de barras das vendas por mês"), "data_charts");
  assert.equal(ids("gere um gráfico desta planilha"), "data_charts");
  assert.equal(ids("o que este gráfico mostra?"), "data_charts");
  assert.equal(ids("crie uma apresentação com gráficos sobre energia"), "presentation_outline");
  assert.equal(ids("monte uma planilha de gastos com gráfico"), "spreadsheet_builder");
  assert.equal(ids("dicas para um designer gráfico iniciante"), null);
});

test("with data attached, the request chooses between analysis, chart, a data topic and the simple analyst", () => {
  const ask = (prompt, enabledSkills) => resolveChatSkillId({ prompt, hasTabularData: true, documentCount: 1, enabledSkills });
  assert.equal(ask("qual mês vendeu mais?"), "data_analyst");
  assert.equal(ask("quanto soma esta planilha?"), "data_analyst");
  assert.equal(ask("procure tendências e anomalias"), "deep_data_analysis");
  assert.equal(ask("faça um gráfico das vendas"), "data_charts");
  assert.equal(ask("faça a conciliação bancária"), "finance_accounting");
  assert.equal(ask("calcule o turnover por área"), "hr_people");
  assert.equal(ask("some os valores por contrato"), "data_analyst");
  assert.equal(ask("procure tendências e anomalias", { deep_data_analysis: false }), "data_analyst");
});

test("proofreading accepts 'corrija' and leaves code alone", () => {
  assert.equal(ids("corrija este texto"), "proofreading");
  assert.equal(ids("corrija o bug deste código"), null);
  assert.equal(ids("revise este código em Python"), null);
});

test("words that only look like PDF actions do not pick the PDF reader", () => {
  assert.equal(ids("o que significa a cláusula 3 deste PDF?"), null);
  assert.equal(ids("o PDF de abril traz qual valor?"), null);
  assert.equal(ids("sign this PDF"), "pdf_viewer");
});

test("every skill has its description in the three languages", async () => {
  const { setLanguage } = await import("../i18n/index.js");
  const store = new Map();
  globalThis.window = {
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
  };
  const seen = {};
  for (const lang of ["en", "pt", "es"]) {
    setLanguage(lang);
    seen[lang] = AGENT_SKILLS.map((skill) => skill.description);
    seen[lang].forEach((text, i) => assert.doesNotMatch(text, /^agents\./, `${AGENT_SKILLS[i].id} in ${lang}`));
  }
  delete globalThis.window;
  AGENT_SKILLS.forEach((skill, i) => {
    assert.notEqual(seen.pt[i], seen.en[i], `${skill.id} falls back to English in pt`);
    assert.notEqual(seen.es[i], seen.en[i], `${skill.id} falls back to English in es`);
  });
});

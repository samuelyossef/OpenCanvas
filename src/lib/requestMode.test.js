import { test } from "node:test";
import assert from "node:assert/strict";
import { buildThinkingConfig, isAppRequest, isBasicRequest, isToolUseStep, needsTask, thinkingLevelForRole } from "./requestMode.js";

test("em Auto, planejador e buscas do Deep Research pensam em LOW; a síntese mantém o nível", () => {
  assert.equal(thinkingLevelForRole({ modelChoice: "Auto", researchRole: "planner", thinkingLevel: "HIGH" }), "LOW");
  assert.equal(thinkingLevelForRole({ modelChoice: "Auto", researchRole: "worker", thinkingLevel: "XHIGH" }), "LOW");
  assert.equal(thinkingLevelForRole({ modelChoice: "Auto", researchRole: "synthesis", thinkingLevel: "XHIGH" }), "XHIGH");
});

test("modelo escolhido pelo usuário e chamadas fora do Deep Research não mudam o nível", () => {
  assert.equal(thinkingLevelForRole({ modelChoice: "Pro", researchRole: "planner", thinkingLevel: "HIGH" }), "HIGH");
  assert.equal(thinkingLevelForRole({ modelChoice: "Deep", researchRole: "worker", thinkingLevel: "XHIGH" }), "XHIGH");
  assert.equal(thinkingLevelForRole({ modelChoice: "Auto", thinkingLevel: "MEDIUM" }), "MEDIUM");
});

test("greetings and short factual questions are basic", () => {
  assert.equal(isBasicRequest({ prompt: "Oi, tudo bem?" }), true);
  assert.equal(isBasicRequest({ prompt: "Qual é a capital da França?" }), true);
  assert.equal(isBasicRequest({ prompt: "o que é um agente de IA?" }), true);
  assert.equal(isBasicRequest({ prompt: "me conta uma curiosidade sobre o espaço" }), true);
});

test("task words, links and long messages need a task", () => {
  assert.equal(needsTask({ prompt: "Crie um plano de marketing para o trimestre" }), true);
  assert.equal(needsTask({ prompt: "Analise este contrato com cuidado" }), true);
  assert.equal(needsTask({ prompt: "Escreva um script em Python que lê um CSV" }), true);
  assert.equal(needsTask({ prompt: "Resuma https://example.com/artigo" }), true);
  assert.equal(needsTask({ prompt: "x ".repeat(250) }), true);
});

test("a file alone is not a task, but a request about it can be", () => {
  assert.equal(needsTask({ prompt: "Oi", files: [{ name: "a.pdf" }] }), false);
  assert.equal(needsTask({ prompt: "Resuma o contrato com cuidado", files: [{ name: "a.pdf" }] }), true);
});

test("search, research, image, Canvas and high decision complexity need a task", () => {
  assert.equal(needsTask({ prompt: "Oi", search: true }), true);
  assert.equal(needsTask({ prompt: "Oi", research: true }), true);
  assert.equal(needsTask({ prompt: "Oi", imageMode: true }), true);
  assert.equal(needsTask({ prompt: "Oi", isIncrementalEdit: true }), true);
  assert.equal(needsTask({ prompt: "Oi", hasSystemInstruction: true }), true);
  assert.equal(needsTask({ prompt: "Quanto custa?", decisionComplexity: 2 }), true);
  assert.equal(needsTask({ prompt: "Quanto custa?", decisionComplexity: 1 }), false);
});

test("empty text is basic with no task", () => {
  assert.equal(isBasicRequest({ prompt: "   " }), true);
  assert.equal(isBasicRequest({}), true);
});

test("thinking is off by default and not returned", () => {
  assert.deepEqual(buildThinkingConfig({ enabled: false, thinkingLevel: "HIGH" }), {
    thinkingLevel: "MINIMAL",
    includeThoughts: false,
  });
});

test("thinking keeps the chosen level and returns thoughts only for a task", () => {
  assert.deepEqual(buildThinkingConfig({ enabled: true, thinkingLevel: "HIGH" }), {
    thinkingLevel: "HIGH",
    includeThoughts: true,
  });
});

test("only agent skills and connected app calls count as tool use", () => {
  assert.equal(isToolUseStep({ type: "skill", label: "Skill carregada" }), true);
  assert.equal(isToolUseStep({ type: "route", title: "Apps conectados (Composio): GMAIL_FETCH" }), true);
  assert.equal(isToolUseStep({ type: "route", label: "Modelo selecionado: OpenRouter · x" }), false);
  assert.equal(isToolUseStep({ type: "thought", label: "Raciocínio do agente atualizado" }), false);
  assert.equal(isToolUseStep({ type: "decision", title: "Decisions API" }), false);
});

test("recognizes requests about connected apps", () => {
  assert.equal(isAppRequest("liste as issues abertas do meu repositório"), true);
  assert.equal(isAppRequest("resuma meus e-mails de hoje"), true);
  assert.equal(isAppRequest("o que é uma tarefa bem escrita?"), false);
});

test("a request that a skill covers is a task, so the skill is not skipped", () => {
  assert.equal(needsTask({ prompt: "revise este texto" }), false);
  assert.equal(needsTask({ prompt: "revise este texto", hasIntentSkill: true }), true);
});

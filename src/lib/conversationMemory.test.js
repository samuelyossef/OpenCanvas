import test from "node:test";
import assert from "node:assert/strict";

import {
  CONTEXT_MAX_TURNS,
  MESSAGE_CHAR_CAP,
  buildSummaryPrompt,
  formatSummaryForPrompt,
  planChatContext,
  prepareChatMemory,
} from "./conversationMemory.js";

function msgs(n, size = 10) {
  return Array.from({ length: n }, (_, i) => ({
    id: `m${i}`,
    role: i % 2 === 0 ? "user" : "assistant",
    text: `${i}:`.padEnd(size, "x"),
  }));
}

test("conversa curta vai inteira ao modelo e não pede resumo", () => {
  const plan = planChatContext(msgs(4));
  assert.equal(plan.history.length, 4);
  assert.equal(plan.toSummarize.length, 0);
  assert.equal(plan.previousSummary, null);
});

test("mensagens vazias e de outros papéis ficam de fora da memória", () => {
  const history = [
    { id: "a", role: "user", text: "oi" },
    { id: "b", role: "system", text: "ignorar" },
    { id: "c", role: "assistant", text: "   " },
    { id: "d", role: "assistant", text: "olá" },
  ];
  const plan = planChatContext(history);
  assert.deepEqual(
    plan.history.map((m) => m.id),
    ["a", "d"]
  );
});

test("trecho que estoura o orçamento vai para resumo, o mais recente fica na íntegra", () => {
  const plan = planChatContext(msgs(10, 100), null, 350);
  assert.equal(plan.history.at(-1).id, "m9");
  assert.ok(plan.history.length < 10);
  assert.equal(plan.toSummarize.length + plan.history.length, 10);
  assert.equal(plan.toSummarize[0].id, "m0");
});

test("mais de CONTEXT_MAX_TURNS mensagens: o excedente também vai para resumo", () => {
  const plan = planChatContext(msgs(CONTEXT_MAX_TURNS + 5, 5), null, 1_000_000);
  assert.ok(plan.history.length <= CONTEXT_MAX_TURNS);
  assert.equal(plan.history[0].role, "user");
  assert.equal(plan.toSummarize.length + plan.history.length, CONTEXT_MAX_TURNS + 5);
});

test("mensagem gigante é cortada e não estoura o orçamento sozinha", () => {
  const huge = { id: "h", role: "user", text: "a".repeat(MESSAGE_CHAR_CAP * 3) };
  const plan = planChatContext([huge], null, 100);
  assert.equal(plan.history.length, 1);
  assert.ok(plan.history[0].text.length <= MESSAGE_CHAR_CAP + 100);
  assert.match(plan.history[0].text, /cortado/);
});

test("resumo salvo cobre até a mensagem indicada e não é resumido de novo", () => {
  const history = msgs(6, 5);
  const plan = planChatContext(history, { text: "resumo antigo", upToMessageId: "m3" });
  assert.equal(plan.previousSummary, "resumo antigo");
  assert.deepEqual(
    plan.history.map((m) => m.id),
    ["m4", "m5"]
  );
  assert.equal(plan.toSummarize.length, 0);
});

test("resumo cujo ponto de corte sumiu (mensagem editada ou apagada) é descartado", () => {
  const plan = planChatContext(msgs(4), { text: "resumo", upToMessageId: "gone" });
  assert.equal(plan.previousSummary, null);
  assert.equal(plan.history.length, 4);
});

test("prepareChatMemory gera resumo só quando há trecho para compactar e devolve o ponto de corte", async () => {
  const calls = [];
  const summarize = async (input) => {
    calls.push(input);
    return "  Usuário quer um app de tarefas.  ";
  };
  const out = await prepareChatMemory({ messages: msgs(6, 5000), summary: null, summarize, rawBudget: 11000 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].previousSummary, null);
  assert.equal(calls[0].messages[0].id, "m0");
  assert.equal(out.summary, "Usuário quer um app de tarefas.");
  assert.equal(out.newSummary.text, "Usuário quer um app de tarefas.");
  assert.equal(out.newSummary.upToMessageId, calls[0].messages.at(-1).id);
  assert.ok(out.history.length >= 1);
});

test("prepareChatMemory não chama o modelo quando nada precisa ser compactado", async () => {
  let called = false;
  const out = await prepareChatMemory({
    messages: msgs(3),
    summary: null,
    summarize: async () => {
      called = true;
      return "x";
    },
  });
  assert.equal(called, false);
  assert.equal(out.newSummary, null);
  assert.equal(out.history.length, 3);
});

test("falha ao resumir não derruba o turno: segue com o resumo antigo e tenta de novo depois", async () => {
  const out = await prepareChatMemory({
    messages: msgs(6, 5000),
    summary: { text: "antigo", upToMessageId: "m0" },
    summarize: async () => {
      throw new Error("offline");
    },
    rawBudget: 11000,
  });
  assert.equal(out.newSummary, null);
  assert.equal(out.summary, "antigo");
  assert.equal(out.history[0].role, "user");
});

test("resposta vazia do resumo é tratada como falha", async () => {
  const out = await prepareChatMemory({
    messages: msgs(6, 5000),
    summary: null,
    summarize: async () => "   ",
    rawBudget: 11000,
  });
  assert.equal(out.newSummary, null);
  assert.equal(out.summary, null);
});

test("prompt de resumo inclui o resumo anterior e o trecho novo na ordem certa", () => {
  const prompt = buildSummaryPrompt("Fatos antigos", [{ role: "assistant", text: "Posso ajudar." }]);
  assert.match(prompt, /Resumo anterior/);
  assert.ok(prompt.indexOf("Fatos antigos") < prompt.indexOf("Assistente: Posso ajudar."));
});

test("formatSummaryForPrompt deixa claro que o bloco é memória, não pergunta do usuário", () => {
  const block = formatSummaryForPrompt("  Decidimos usar Vite.  ");
  assert.match(block, /^\[Resumo da conversa anterior/);
  assert.match(block, /Decidimos usar Vite\.\n\[Fim do resumo\]$/);
});

test("histórico enviado começa sempre com mensagem do usuário", () => {
  const history = [
    { id: "a", role: "user", text: "x".repeat(4000) },
    { id: "b", role: "assistant", text: "y".repeat(4000) },
    { id: "c", role: "user", text: "z".repeat(4000) },
    { id: "d", role: "assistant", text: "w".repeat(4000) },
  ];
  // Orçamento cabe só as três últimas: a primeira que sobra é do assistente.
  const plan = planChatContext(history, null, 12000);
  assert.equal(plan.history[0].role, "user");
  assert.equal(plan.history[0].id, "c");
  assert.deepEqual(plan.toSummarize.map((m) => m.id), ["a", "b"]);
});

test("takeSummaryChunk limita o texto de cada resumo e sempre leva ao menos uma mensagem", async () => {
  const { takeSummaryChunk } = await import("./conversationMemory.js");
  const many = Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, role: "user", text: "a".repeat(4000) }));
  const chunk = takeSummaryChunk(many, 9000);
  assert.equal(chunk.length, 2);
  assert.equal(takeSummaryChunk(many, 10).length, 1);
});

test("prepareChatMemory resume só um pedaço por vez e o ponto de corte acompanha o pedaço", async () => {
  const seen = [];
  const big = Array.from({ length: 12 }, (_, i) => ({ id: `q${i}`, role: i % 2 ? "assistant" : "user", text: "b".repeat(4000) }));
  const out = await prepareChatMemory({
    messages: big,
    summary: null,
    rawBudget: 8000,
    summarize: async ({ messages }) => {
      seen.push(messages.map((m) => m.id));
      return "resumo";
    },
  });
  assert.equal(seen.length, 1);
  assert.ok(seen[0].length < 12);
  assert.equal(out.newSummary.upToMessageId, seen[0].at(-1));
});

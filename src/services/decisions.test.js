import test from "node:test";
import assert from "node:assert/strict";

const storage = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
  },
};

const { decide, OPENROUTER_MODEL, OPENROUTER_FALLBACKS } = await import("./decisions.js");

const questions = { q: { type: "noul", instructions: "?", criteria: { true_description: "sim", false_description: "não" } } };
const ok = (model = "m") => new Response(JSON.stringify({ model, answers: { q: { noul: 0.9 } }, usage: { cost: 0.00002 } }));

/** Runs `decide` with scripted responses and returns its result and the requests sent. */
async function run({ provider = "gemini", keys = true, prefs, disabled, responses = [ok()], task = "routing", signal } = {}) {
  storage.clear();
  storage.set("espaco-branco:active-provider", provider);
  if (keys) {
    storage.set("espaco-branco:gemini-api-key", "AIza-test");
    storage.set("espaco-branco:openrouter-api-key", "sk-or-test");
  }
  if (prefs) storage.set("espaco-branco:openrouter-prefs", JSON.stringify(prefs));
  if (disabled) storage.set("espaco-branco:decisions-enabled", "false");
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    sent.push({ url, body: JSON.parse(init.body), signal: init.signal });
    const next = responses.shift();
    return typeof next === "function" ? next(init) : next;
  };
  try {
    return { result: await decide({ task, state: "x", questions, signal }), sent };
  } finally {
    globalThis.fetch = realFetch;
  }
}

test("Gemini ativo: só o Google recebe, no formato do Gemini", async () => {
  const { result, sent } = await run();
  assert.equal(sent.length, 1);
  assert.match(sent[0].url, /googleapis/);
  assert.equal(sent[0].body.input, "x");
  assert.equal(sent[0].body.questions.q.criteria.true_description, "sim");
  assert.equal(result.provider, "gemini");
  assert.equal(result.usage.cost, 0.00002);
});

test("OpenRouter ativo sem modelo escolhido: par padrão e preferências de privacidade", async () => {
  const { result, sent } = await run({ provider: "openrouter", prefs: { routing: { zdr: true } }, responses: [new Response("{}", { status: 429 }), ok("b")] });
  assert.match(sent[0].url, /openrouter/);
  assert.deepEqual(sent.map((s) => s.body.model), [OPENROUTER_MODEL, ...OPENROUTER_FALLBACKS]);
  assert.equal(sent[0].body.provider.zdr, true);
  assert.equal(sent[0].body.questions.q.criteria.true, "sim");
  assert.equal(result.provider, "openrouter");
  assert.equal(result.model, "b");
});

test("o modelo escolhido na aba Decisions tem prioridade", async () => {
  const { sent } = await run({ provider: "openrouter", prefs: { functions: { decisions: { model: "meu/modelo" } } } });
  assert.equal(sent[0].body.model, "meu/modelo");
});

test("queda de rede no primeiro modelo tenta o reserva", async () => {
  const { result, sent } = await run({ provider: "openrouter", responses: [() => { throw new TypeError("fetch failed"); }, ok("b")] });
  assert.equal(sent.length, 2);
  assert.equal(result.model, "b");
});

test("sem resposta útil devolve null: erro, resposta vazia e tempo esgotado", async () => {
  assert.equal((await run({ responses: [new Response("{}", { status: 500 })] })).result, null);
  assert.equal((await run({ responses: [new Response('{"answers":{}}')] })).result, null);
  const hang = (init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new DOMException("x", "AbortError"))));
  assert.equal((await run({ responses: [hang] })).result, null);
});

test("chave recusada (401) e cancelamento continuam sendo erros", async () => {
  await assert.rejects(run({ responses: [new Response("{}", { status: 401 })] }), { status: 401 });
  await assert.rejects(run({ provider: "openrouter", responses: [new Response("{}", { status: 401 })] }), { status: 401 });
  await assert.rejects(run({ signal: AbortSignal.abort() }), { name: "AbortError" });
});

test("desligado ou sem chave não chama; o preenchimento de coluna é um clique e continua", async () => {
  assert.equal((await run({ disabled: true })).sent.length, 0);
  assert.equal((await run({ disabled: true, task: "coverage" })).sent.length, 0);
  assert.equal((await run({ disabled: true, task: "column" })).sent.length, 1);
  assert.equal((await run({ keys: false })).sent.length, 0);
});

/** Routes a request through gemini.js with the given Decisions answers. */
async function route(answers) {
  const { callGeminiDecisionsAPI } = await import("./gemini.js");
  storage.clear();
  storage.set("espaco-branco:gemini-api-key", "AIza-test");
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ answers }));
  try {
    return await callGeminiDecisionsAPI({ prompt: "Escreva um relatório" });
  } finally {
    globalThis.fetch = realFetch;
  }
}

test("roteamento: o que não foi respondido fica sem valor, e nada respondido vale como sem decisão", async () => {
  const partial = await route({ intent: { choice: "document", probabilities: { document: 0.9 } }, complexity: { type: "refusal" } });
  assert.equal(partial.intent, "document");
  assert.equal(partial.complexityScore, undefined);
  assert.equal(partial.needsLiveWeb, false);
  assert.equal(partial.summaryBadge, "gemini-decision-2 (90%)");
  assert.equal(await route({ intent: { type: "refusal" } }), null);
});

test("cortes da avaliação: a skill pede 0,90 de confiança e o Canvas abre a partir de 0,53", async () => {
  const read = (confidence, noul) => route({ skill: { choice: "editorial_writer", confidence }, open_in_canvas: { noul } });
  const below = await read(0.89, 0.52);
  assert.deepEqual([below.selectedSkill, below.openInCanvas], [null, false]);
  const at = await read(0.9, 0.53);
  assert.deepEqual([at.selectedSkill, at.openInCanvas], ["editorial_writer", true]);
});

// Headers arrive at once and the body never does; like fetch, the stream errors when the signal aborts.
const stalledBody = (init) =>
  new Response(new ReadableStream({ start: (c) => init.signal.addEventListener("abort", () => c.error(new DOMException("x", "AbortError"))) }));

test("o tempo limite cobre a leitura do corpo, e o OpenRouter passa ao reserva", { timeout: 8000 }, async () => {
  const { result, sent } = await run({ provider: "openrouter", responses: [stalledBody, ok("b")] });
  assert.equal(sent.length, 2);
  assert.equal(result.model, "b");
  assert.equal((await run({ responses: [stalledBody] })).result, null);
});

/** Runs a gemini.js call with scripted Decisions answers and returns its result and the bodies sent. */
async function capture(call, answers = {}) {
  const gemini = await import("./gemini.js");
  storage.clear();
  storage.set("espaco-branco:gemini-api-key", "AIza-test");
  const bodies = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    bodies.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ answers }));
  };
  try {
    return { result: await call(gemini), bodies };
  } finally {
    globalThis.fetch = realFetch;
  }
}

test("roteamento: oferece todas as skills ligadas, e só elas", async () => {
  const { bodies } = await capture((g) => g.callGeminiDecisionsAPI({ prompt: "Write a report", enabledSkills: { translation: false } }));
  const offered = Object.keys(bodies[0].questions.skill.criteria);
  assert.ok(offered.includes("proofreading") && offered.includes("none"));
  assert.equal(offered.includes("translation"), false);
});

test("roteamento: sem skill ligada a pergunta de skill não vai (a API pede ao menos duas opções)", async () => {
  const { NO_AGENT_SKILLS } = await import("../config/agents.js");
  const { bodies } = await capture((g) => g.callGeminiDecisionsAPI({ prompt: "Write a report", enabledSkills: NO_AGENT_SKILLS }));
  assert.equal("skill" in bodies[0].questions, false);
  assert.ok("intent" in bodies[0].questions);
});

test("roteamento: as mensagens anteriores vão como contexto", async () => {
  const { bodies } = await capture((g) => g.callGeminiDecisionsAPI({ prompt: "agora em tabela", earlier: ["Compare os planos"] }));
  assert.match(bodies[0].input, /Compare os planos[\s\S]*Current request:\nagora em tabela/);
});

test("Canvas: pedido curto sem alvo vira pergunta só com resposta confiante", async () => {
  const ask = (noul) => capture((g) => g.askVagueEdit({ prompt: "Improve this." }), { vague: { noul } });
  assert.equal((await ask(0.95)).result, true);
  assert.equal((await ask(0.6)).result, false);
  assert.equal((await capture((g) => g.askVagueEdit({ prompt: "Improve this." }))).result, false);
});

test("Canvas: pedido longo ou saudação não chama o Decisions", async () => {
  for (const prompt of ["Rewrite the introduction so that it sounds more formal and fits in three short sentences, please.", "thanks!"]) {
    const { result, bodies } = await capture((g) => g.askVagueEdit({ prompt }), { vague: { noul: 0.99 } });
    assert.equal(result, false);
    assert.equal(bodies.length, 0);
  }
});

test("preço por token: fixo no Gemini; no OpenRouter, o do modelo no catálogo ou desconhecido", async () => {
  const { decisionsPrice } = await import("./decisions.js");
  const storage = new Map([["espaco-branco:gemini-api-key", "AIza-test"]]);
  const previous = globalThis.window;
  globalThis.window = { localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) } };
  const realFetch = globalThis.fetch;
  try {
    assert.equal(await decisionsPrice(), 0.1 / 1e6);
    storage.set("espaco-branco:openrouter-api-key", "sk-or-test");
    storage.set("espaco-branco:active-provider", "openrouter");
    globalThis.fetch = async () => new Response(JSON.stringify({ data: [{ id: "typesafe/jev-1.16", pricing: { prompt: "0.000000042" } }] }));
    assert.equal(await decisionsPrice(), 0.000000042);
  } finally {
    globalThis.fetch = realFetch;
    globalThis.window = previous;
  }
});

test("extração usa o modelo de extração, não o escolhido na aba, e só com OpenRouter", async () => {
  assert.equal((await run({ task: "extract" })).sent.length, 0);
  const cut = new Response(JSON.stringify({ model: "liquid/d1.2", answers: { q: { noul: 1 } }, truncated: true }));
  const { result, sent } = await run({
    task: "extract",
    provider: "openrouter",
    disabled: true,
    prefs: { functions: { decisions: { model: "meu/modelo" } }, routing: { zdr: true } },
    responses: [new Response("{}", { status: 429 }), cut],
  });
  assert.deepEqual(sent.map((s) => s.body.model), ["cloudflare/clairic", "liquid/d1.2"]);
  assert.equal(sent[0].body.provider.zdr, true);
  assert.equal(result.truncated, true);
});

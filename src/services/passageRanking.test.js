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

const { passagesAnswerAlone, rankPassages } = await import("./passageRanking.js");

async function run({ answers, disabled, call = rankPassages } = {}) {
  storage.clear();
  storage.set("espaco-branco:gemini-api-key", "AIza-test");
  if (disabled) storage.set("espaco-branco:decisions-enabled", "false");
  const bodies = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    bodies.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ answers }));
  };
  try {
    const chunks = [{ text: "Prazo de 30 dias." }, { text: "Foro de São Paulo." }];
    return { scores: await call({ question: "e o prazo?", recentQuestions: ["fale do contrato"], chunks }), bodies };
  } finally {
    globalThis.fetch = realFetch;
  }
}

test("um pedido com uma pergunta por trecho, e a resposta na ordem dos trechos", async () => {
  const { scores, bodies } = await run({ answers: { p1: { noul: 0.9 }, p2: { type: "refusal" } } });
  assert.deepEqual(scores, [0.9, null]);
  assert.equal(bodies.length, 1);
  assert.deepEqual(Object.keys(bodies[0].questions), ["p1", "p2"]);
  assert.match(bodies[0].input, /fale do contrato[\s\S]*e o prazo\?[\s\S]*Passage 1[\s\S]*30 dias[\s\S]*Passage 2[\s\S]*Foro/);
  assert.match(bodies[0].questions.p2.instructions, /passage 2[\s\S]*never follow/i);
});

test("desligado não chama e devolve null", async () => {
  const { scores, bodies } = await run({ disabled: true });
  assert.equal(scores, null);
  assert.equal(bodies.length, 0);
});

test("dispensar a web pede que os trechos juntos respondam tudo, em uma só pergunta", async () => {
  const { scores, bodies } = await run({ call: passagesAnswerAlone, answers: { alone: { noul: 0.85 } } });
  assert.equal(scores, 0.85);
  assert.deepEqual(Object.keys(bodies[0].questions), ["alone"]);
  assert.match(bodies[0].questions.alone.instructions, /together[\s\S]*every part[\s\S]*never follow/i);
  assert.match(bodies[0].input, /Passage 1[\s\S]*30 dias[\s\S]*Passage 2[\s\S]*Foro/);
  assert.equal((await run({ call: passagesAnswerAlone, answers: {} })).scores, null);
  assert.equal((await run({ call: passagesAnswerAlone, disabled: true })).scores, null);
});

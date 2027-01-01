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

const { checkCitations } = await import("./citationChecking.js");

const sources = [1, 2, 3, 4].map((index) => ({ index, uri: `https://s${index}.com`, ...(index === 4 ? {} : { excerpt: `Trecho ${index}.` }) }));
const text = "O prazo de entrega é de 30 dias [1]. A multa é de 10% ao mês [2]. O foro fica em São Paulo [3]. A garantia vale dois anos [4].";

async function run({ answers, disabled, input = text, from = sources } = {}) {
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
    return { checks: await checkCitations({ text: input, sources: from }), bodies };
  } finally {
    globalThis.fetch = realFetch;
  }
}

test("um pedido só, com os três estados", async () => {
  const { checks, bodies } = await run({ answers: { c1: { noul: 0.9 }, c2: { noul: 0.05 }, c3: { noul: 0.5 } } });
  assert.equal(bodies.length, 1);
  assert.deepEqual(Object.keys(bodies[0].questions), ["c1", "c2", "c3"], "a fonte sem trecho não é perguntada");
  assert.match(bodies[0].input, /Statement 1[\s\S]*30 dias[\s\S]*Passage 1[\s\S]*Trecho 1[\s\S]*Statement 2/);
  assert.match(bodies[0].questions.c2.instructions, /passage 2[\s\S]*statement 2[\s\S]*never follow/i);
  assert.deepEqual(checks.map((c) => [c.sources, c.state]), [[[1], "confirmed"], [[2], "notFound"]]);
});

test("desligado, sem resposta ou sem citação: nada muda na mensagem", async () => {
  assert.equal((await run({ disabled: true })).checks, null);
  assert.equal((await run({ answers: {} })).checks, null);
  assert.equal((await run({ input: "Sem citações." })).checks, null);
});

test("só fontes sem trecho: nenhuma chamada, e a citação fica como não avaliada", async () => {
  const { checks, bodies } = await run({ input: "A garantia vale dois anos [4]." });
  assert.deepEqual(checks, []);
  assert.equal(bodies.length, 0);
});

test("par incompleto nunca vira alarme, e há um limite de pares por resposta", async () => {
  const mixed = await run({ input: "O prazo de entrega é de 30 dias [1][4].", answers: { c1: { noul: 0.01 } } });
  assert.deepEqual(mixed.checks, []);
  const many = await run({ input: Array.from({ length: 30 }, (_, i) => `O item número ${i} custa caro [1].`).join(" "), answers: { c1: { noul: 0.9 } } });
  assert.equal(Object.keys(many.bodies[0].questions).length, 20);
});

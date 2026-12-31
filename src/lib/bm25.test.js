import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBm25Index, searchBm25, stemPlural, tokenize } from "./bm25.js";

test("tokenize remove acentos, caixa alta e stopwords", () => {
  assert.deepEqual(tokenize("A decisão do Contrato é válida"), ["decisao", "contrato", "valida"]);
});

test("plural e singular viram o mesmo termo, em português e inglês", () => {
  assert.deepEqual(tokenize("contratos"), tokenize("contrato"));
  assert.deepEqual(tokenize("casas"), tokenize("casa"));
  assert.deepEqual(tokenize("ações"), tokenize("ação"));
  assert.deepEqual(tokenize("jornais"), tokenize("jornal"));
  assert.deepEqual(tokenize("policies"), tokenize("policy"));
  assert.deepEqual(tokenize("results"), tokenize("result"));
});

test("stemPlural mantém palavras que não são plural", () => {
  assert.equal(stemPlural("status"), "status");
  assert.equal(stemPlural("lapis"), "lapis");
  assert.equal(stemPlural("bus"), "bus");
  assert.equal(stemPlural("gas"), "gas");
});

test("stopwords comuns de pergunta não entram na busca", () => {
  assert.deepEqual(tokenize("Quais são os prazos e as multas?"), ["prazo", "multa"]);
  assert.deepEqual(tokenize("What are the limitations of this study?"), ["limitation", "study"]);
});

test("busca acha o singular quando a pergunta está no plural", () => {
  const index = buildBm25Index([
    { id: "c1", text: "o contrato prevê multa por atraso" },
    { id: "c2", text: "receita de bolo com ovos" },
  ]);
  const hits = searchBm25(index, "quais as multas por atrasos?", 2);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].chunk.id, "c1");
});

test("o trecho com o termo raro vence o que só tem termos comuns", () => {
  const index = buildBm25Index([
    { id: "c1", text: "prazo de pagamento em trinta dias" },
    { id: "c2", text: "multa por atraso e prazo de entrega com cláusula penal" },
    { id: "c3", text: "cláusula de confidencialidade" },
  ]);
  const hits = searchBm25(index, "multa atraso", 3);
  assert.equal(hits[0].chunk.id, "c2");
  assert.ok(hits.every((h) => h.score > 0));
});

test("sem termo em comum, nada é devolvido", () => {
  const index = buildBm25Index([{ id: "c1", text: "receita de bolo" }]);
  assert.deepEqual(searchBm25(index, "contrato social"), []);
});

test("índice vazio e consulta vazia não quebram", () => {
  assert.deepEqual(searchBm25(buildBm25Index([]), "qualquer"), []);
  const index = buildBm25Index([{ id: "c1", text: "texto" }]);
  assert.deepEqual(searchBm25(index, "de a o"), []);
});

test("k limita a quantidade de resultados", () => {
  const chunks = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, text: `prazo número ${i}` }));
  assert.equal(searchBm25(buildBm25Index(chunks), "prazo", 4).length, 4);
});

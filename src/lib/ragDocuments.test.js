import { test } from "node:test";
import assert from "node:assert/strict";
import { DOC_KEY_PREFIX, buildDocumentIndex, documentFileNames, documentFindings, pinpointLine } from "./ragDocuments.js";

const pages = [
  { source: { fileName: "contrato.pdf", page: 2 }, origin: "ocr", lines: [{ text: "Multa por atraso de 10% ao mês", score: 0.9 }] },
  { source: { fileName: "contrato.pdf", page: 3 }, origin: "ocr", lines: [{ text: "Foro da comarca de São Paulo", score: 0.6 }] },
];

test("sem texto não há índice", async () => {
  assert.equal(await buildDocumentIndex([]), null);
});

test("a busca devolve achados com arquivo, página e confiança", async () => {
  const doc = await buildDocumentIndex(pages);
  const [first] = documentFindings(doc, "multa atraso");
  assert.ok(first.key.startsWith(DOC_KEY_PREFIX));
  assert.equal(first.label, '"contrato.pdf", página 2, linha 1 · confiança 90%');
  assert.match(first.text, /Multa por atraso/);
});

test("subpergunta sem relação com o documento não gera achado", async () => {
  assert.deepEqual(documentFindings(await buildDocumentIndex(pages), "receita de bolo"), []);
  assert.deepEqual(documentFindings(null, "multa"), []);
});

test("pinpointLine points to the line that matches the question, with its page line number", async () => {
  const pages = [
    {
      source: { fileName: "relatorio.pdf", page: 2 },
      origin: "text",
      lines: [{ text: "Região | Unidades | Receita" }, { text: "Sul | 540 | 6.750" }, { text: "Total | 1.200 | 15.000" }],
    },
  ];
  const { chunks } = await buildDocumentIndex(pages);
  const { pinpointLine } = await import("./ragDocuments.js");
  const found = pinpointLine(chunks[0], "quantas unidades o Sul vendeu?");
  assert.equal(found.kind, "line");
  assert.equal(found.number, 2);
  assert.match(found.excerpt, /Sul \| 540/);
});

test("when the best match is a table header, the whole table is the source", async () => {
  const pages = [
    {
      source: { fileName: "relatorio.pdf", page: 2 },
      origin: "text",
      lines: [{ text: "| Região | Margem |" }, { text: "| --- | --- |" }, { text: "| Sul | 34% |" }],
    },
  ];
  const { chunks } = await buildDocumentIndex(pages);
  const { pinpointLine } = await import("./ragDocuments.js");
  const found = pinpointLine(chunks[0], "qual a margem?");
  assert.equal(found.kind, "table");
  assert.match(found.excerpt, /Sul \| 34%/);
});

test("when no line matches, the whole chunk is the source", async () => {
  const { chunks } = await buildDocumentIndex([{ source: { fileName: "a.pdf", page: 1 }, origin: "text", lines: [{ text: "texto sem relação" }] }]);
  const { pinpointLine } = await import("./ragDocuments.js");
  assert.equal(pinpointLine(chunks[0], "receita de bolo").kind, "passage");
});

test("pinpointLine cites the whole table when a table row matches", () => {
  const chunk = {
    text: "| Região | Unidades | Receita |\n| Sul | 540 | 6.750 |\n| Sudeste | 620 | 4.750 |",
    lineStart: 1,
    lineNumbers: [2, 3, 4],
  };
  const found = pinpointLine(chunk, "receita do sudeste");
  assert.equal(found.kind, "table");
  assert.match(found.excerpt, /Região[\s\S]*Sudeste/);
});

test("pinpointLine matches words without accents", () => {
  const chunk = { text: "Nota interna\nDecisão tomada em março: 40 unidades", lineStart: 1, lineNumbers: [4, 5] };
  const found = pinpointLine(chunk, "qual foi a decisao?");
  assert.equal(found.kind, "line");
  assert.equal(found.number, 5);
});

test("pinpointLine does not cite a page heading for a question that names the page", () => {
  const chunk = {
    text: "## Página 2\n| Região | Unidades | Receita |\n| Sudeste | 620 | 4.750 |",
    lineStart: 1,
    lineNumbers: [1, 2, 3],
  };
  const found = pinpointLine(chunk, "de qual página vem a receita do Sudeste?");
  assert.equal(found.kind, "table");
  assert.match(found.excerpt, /Sudeste/);
});

test("followUpPassages: documento curto vai inteiro, trecho por trecho, na ordem do texto", async () => {
  const { followUpPassages } = await import("./ragDocuments.js");
  const doc = await buildDocumentIndex(pages);
  const passages = followUpPassages(doc, "quanto é a multa?");
  assert.equal(passages.length, doc.chunks.length);
  assert.equal(passages.map((p) => p.text).join("\n"), doc.chunks.map((c) => c.text).join("\n"));
  assert.match(passages[0].where, /^página 2/);
});

test("followUpPassages: documento longo manda chunks inteiros, com teto de trechos e caracteres", async () => {
  const { followUpPassages, FOLLOW_UP_CHARS, FOLLOW_UP_CHUNKS } = await import("./ragDocuments.js");
  const filler = (n) => Array.from({ length: n }, (_, i) => ({ text: `Linha ${i} com texto corrente sobre o contrato e seus anexos gerais, sem tema.`, score: 0.9 }));
  const longPages = [1, 2, 3, 4, 5, 6, 7, 8].map((page) => ({
    source: { fileName: "longo.pdf", page },
    origin: "ocr",
    lines: page === 5 ? [...filler(60), { text: "Cláusula especial de rescisão antecipada: multa de 35% do valor.", score: 0.9 }, ...filler(60)] : filler(120),
  }));
  const doc = await buildDocumentIndex(longPages);
  assert.ok(doc.chunks.reduce((s, c) => s + c.text.length, 0) > 24000, "o documento de teste precisa ser longo");
  const passages = followUpPassages(doc, "qual a multa da rescisão antecipada?");
  assert.ok(passages.length > 0 && passages.length <= FOLLOW_UP_CHUNKS);
  const total = passages.reduce((s, p) => s + p.text.length, 0);
  assert.ok(total <= FOLLOW_UP_CHARS || passages.length === 1);
  assert.ok(passages.some((p) => p.text.includes("rescisão antecipada")), "o trecho da cláusula vai inteiro");
  assert.ok(passages[0].text.length > 200, "o trecho é mais que uma linha");
});

test("followUpPassages: sem documento não há trechos", async () => {
  const { followUpPassages } = await import("./ragDocuments.js");
  assert.deepEqual(followUpPassages(null, "x"), []);
});

test("requestedPage: lê 'página 3' e a ordinal antes de 'página' em pt, es e en", async () => {
  const { requestedPage } = await import("./ragDocuments.js");
  assert.equal(requestedPage("resuma a página 3"), 3);
  assert.equal(requestedPage("Resuma a segunda página"), 2);
  assert.equal(requestedPage("resume la tercera pagina"), 3);
  assert.equal(requestedPage("what is on page 12?"), 12);
  assert.equal(requestedPage("what is on the first page"), 1);
  assert.equal(requestedPage("quanto custa por mês?"), null);
});

test("followUpPassages: sem resultado, vai a página pedida; sem página, vai o começo do documento", async () => {
  const { followUpPassages, buildDocumentIndex: build } = await import("./ragDocuments.js");
  const filler = (n, tag) => Array.from({ length: n }, (_, i) => ({ text: `${tag} linha ${i} com texto corrente sem tema definido.`, score: 0.9 }));
  const pagesLong = [1, 2, 3, 4, 5, 6, 7, 8].map((page) => ({
    source: { fileName: "longo.pdf", page },
    origin: "ocr",
    lines: filler(120, `pagina${page}`),
  }));
  const doc = await build(pagesLong);
  assert.ok(doc.chunks.reduce((s, c) => s + c.text.length, 0) > 24000);

  const byPage = followUpPassages(doc, "Resuma a segunda página");
  assert.ok(byPage.length > 0);
  assert.ok(byPage.every((p) => p.where.startsWith("página 2")), "sem trecho de outra página");

  const start = followUpPassages(doc, "e o que mais?");
  assert.ok(start.length > 0);
  assert.ok(start[0].where.startsWith("página 1"), "começa pelo início do documento");
});

test("followUpPassages: as seis perguntas de teste do RAG sempre recebem trechos", async () => {
  const { followUpPassages, buildDocumentIndex: build } = await import("./ragDocuments.js");
  const pagesLong = [1, 2, 3, 4, 5, 6, 7, 8].map((page) => ({
    source: { fileName: "relatorio.pdf", page },
    origin: "ocr",
    lines: Array.from({ length: 120 }, (_, i) => ({ text: `Relatório página ${page}, item ${i}: texto corrente sem tema definido.`, score: 0.9 })),
  }));
  const doc = await build(pagesLong);
  for (const question of ["Quanto custa por mês?", "Como cancelar?", "Quais as limitações do estudo?", "e o que mais?", "Resuma a segunda página", "Qual a multa?"]) {
    assert.ok(followUpPassages(doc, question).length > 0, `sem trechos para: ${question}`);
  }
});

test("o achado do documento vai inteiro, sem cortar em 1.200 caracteres", async () => {
  const longLine = `Multa por atraso de 10% ao mês. ${"Cláusula de detalhe sem interesse. ".repeat(50)}`;
  const doc = await buildDocumentIndex([{ source: { fileName: "longo.pdf", page: 1 }, origin: "text", lines: [{ text: longLine }] }]);
  const [first] = documentFindings(doc, "multa atraso");
  assert.ok(first.text.length > 1200, `texto cortado em ${first.text.length}`);
  assert.equal(first.text, doc.chunks[0].text);
});

test("documentFileNames lista cada arquivo uma vez, na ordem", async () => {
  const doc = await buildDocumentIndex([
    ...pages,
    { source: { fileName: "anexo.pdf", page: 1 }, origin: "text", lines: [{ text: "Prazo de 30 dias" }] },
  ]);
  assert.deepEqual(documentFileNames(doc), ["contrato.pdf", "anexo.pdf"]);
  assert.deepEqual(documentFileNames(null), []);
});

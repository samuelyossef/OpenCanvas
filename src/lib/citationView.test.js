import { test } from "node:test";
import assert from "node:assert/strict";
import {
  citedPlace,
  claimBefore,
  claimForSource,
  describeSource,
  documentCitationSources,
  dropUnreadPages,
  findCitations,
  locateSources,
  passageForClaim,
  sourceLetter,
  splitCitations,
  withDocumentCitations,
} from "./citationView.js";

const TABLE = [
  "Página 2: tabela de vendas por região",
  "| Região | Unidades | Receita (R$) | Margem |",
  "| --- | --- | --- | --- |",
  "| Sul | 540 | 6.750 | 34% |",
  "| Sudeste | 380 | 4.750 | 31% |",
].join("\n");

test("finds numbered citations and every document format the model writes", () => {
  const cites = findCitations(
    'A [1][3] b [2, 4] c [Fonte: "x y.pdf", página 1] d [rel.pdf, página 2, tabela] e ["rel.pdf", página 3, linha 1] f [Source: "a.docx"]'
  );
  assert.deepEqual(cites.map((c) => c.numbers ?? [c.fileName, c.page]), [
    [1], [3], [2, 4], ["x y.pdf", 1], ["rel.pdf", 2], ["rel.pdf", 3], ["a.docx", null],
  ]);
});

test("links, notes and years are not citations", () => {
  assert.deepEqual(findCitations("[1](https://a.com) [2026] [nota] [ver página 2] [a.pdf](https://a.com)"), []);
});

test("splits at known sources and leaves unknown numbers as text", () => {
  const sources = [{ index: 1, uri: "https://a.com" }, { index: 3, uri: "https://c.com" }];
  const parts = splitCitations("Fato [1][3]. Outro [9].", sources);
  assert.deepEqual(parts.map((p) => p.text ?? p.source.index), ["Fato", 1, 3, ". Outro [9]."]);
  assert.deepEqual(splitCitations("Lista[1]", []).map((p) => p.text), ["Lista[1]"]);
});

test("the claim is the sentence before the citation, also when the period comes first", () => {
  const text = "Primeira frase [1]. A receita foi de **R$ 4.750** [2].";
  assert.equal(claimBefore(text, text.indexOf("[2]")), "A receita foi de R$ 4.750");
  assert.equal(claimBefore("Frase um. Frase dois. [1]", 22), "Frase dois.");
});

test("the quote is the table row with the cited value, next to its header", () => {
  const { snippet, quote } = passageForClaim(TABLE, "A receita da região Sudeste foi de R$ 4.750, com 380 unidades");
  assert.equal(quote, "Sudeste · 380 · 4.750 · 31%");
  assert.ok(snippet.startsWith("Região · Unidades · Receita (R$) · Margem Sudeste"));
});

test("the quote is a sentence of the source, and it stays inside the snippet", () => {
  const excerpt = `${"Texto inicial longo ".repeat(20)}. When called with a Promise, the component suspends until it resolves. Next.`;
  const { snippet, quote } = passageForClaim(excerpt, "The component suspends with a Promise until it resolves");
  assert.equal(quote, "When called with a Promise, the component suspends until it resolves.");
  assert.ok(snippet.includes(quote));
  assert.ok(snippet.indexOf(quote) < 80);
});

test("without a real match nothing is highlighted", () => {
  const { snippet, quote } = passageForClaim("Conteúdo sobre jardins.", "O lucro subiu 12%");
  assert.equal(quote, "");
  assert.equal(snippet, "Conteúdo sobre jardins.");
  assert.deepEqual(passageForClaim("", "x"), { snippet: "", quote: "" });
});

test("document citations become one source per page, only for pages that were read", () => {
  const text = "Sudeste: 4.750 [rel.pdf, página 2, tabela]. Sul: 6.750 [\"rel.pdf\", página 2, linha 4]. Inventado [rel.pdf, página 9].";
  const sources = documentCitationSources(text, {
    passages: [{ fileName: "rel.pdf", page: 1, text: "Capa" }, { fileName: "rel.pdf", page: 2, text: TABLE }],
    firstIndex: 3,
    extra: { documentKey: "k" },
  });
  assert.equal(sources.length, 1);
  assert.deepEqual([sources[0].index, sources[0].page, sources[0].documentKey, sources[0].excerpt], [3, 2, "k", TABLE]);
});

test("a page the document does not have is removed; other files stay", () => {
  const passages = [{ fileName: "rel.pdf", page: 2, text: TABLE }];
  assert.equal(
    dropUnreadPages("A [rel.pdf, página 2]. B [rel.pdf, página 8]. C [outro.pdf, página 8] [1].", passages),
    "A [rel.pdf, página 2]. B. C [outro.pdf, página 8] [1]."
  );
});

test("older messages get their document citations numbered after the web sources", () => {
  const list = withDocumentCitations('A [1]. B [Fonte: "r.pdf", página 1].', [{ index: 1, uri: "https://a.com" }]);
  assert.deepEqual(list.map((s) => [s.index, s.fileName ?? null]), [[1, null], [2, "r.pdf"]]);
});

test("research document sources get the stored document and the cited page", () => {
  const sources = [
    { index: 1, uri: "https://a.com" },
    { index: 2, uri: "doc:c3", title: '"r.pdf", página 2, linhas 1–7' },
    { index: 3, uri: "doc:c4", title: '"n.docx", página 1' },
    { index: 4, uri: "doc:c5", title: '"other.pdf", página 3' },
  ];
  const located = locateSources(sources, { documentKey: "k", files: ["r.pdf", "n.docx"] });
  assert.deepEqual(located.map((s) => s.documentKey ?? null), [null, "k", "k", null]);
});

test("describes web and document sources, and never links an unsafe address", () => {
  assert.deepEqual(describeSource({ uri: "https://www.react.dev/x", title: "use" }), {
    url: "https://www.react.dev/x", isDocument: false, domain: "react.dev", title: "use",
  });
  assert.equal(describeSource({ uri: "https://vertexaisearch.cloud.google.com/r/1", title: "vite.dev", domain: "" }).domain, "vite.dev");
  assert.equal(describeSource({ uri: "javascript:alert(1)", title: "x" }).url, null);
  const doc = describeSource({ uri: "doc:c1", title: '"r.pdf", página 2, linhas 1–7' });
  assert.deepEqual([doc.fileName, doc.page, doc.url], ["r.pdf", 2, null]);
});

test("a source of the list opens at the sentence that cites it", () => {
  const sources = [{ index: 1, uri: "doc:r.pdf#2", fileName: "r.pdf", page: 2, excerpt: "| Região | Receita |\n| Sul | 6.750 |\n| Sudeste | 4.750 |" }];
  const text = 'O ano foi bom. O Sudeste vendeu 4.750 ["r.pdf", página 2].';
  const claim = claimForSource(text, sources, sources[0]);
  assert.equal(claim, "O Sudeste vendeu 4.750");
  const place = citedPlace(sources[0], claim);
  assert.deepEqual([place.fileName, place.page, place.quote], ["r.pdf", 2, "Sudeste · 4.750"]);
  assert.equal(claimForSource("Sem citação.", sources, sources[0]), "");
});

test("a line with the label and the value of the claim wins over one that shares more words", () => {
  const receipt = "Recibo fictício nº 0042\nItem: Café torrado 500 g\nQuantidade: 3\nValor unitário: R$ 12,50\nTotal: R$ 37,50\nData: 15/12/2026";
  const quoteFor = (claim) => passageForClaim(receipt, claim).quote;
  assert.equal(quoteFor("Total do recibo: R$ 37,50 (3 unidades de café torrado 500 g a R$ 12,50 cada)"), "Total: R$ 37,50");
  assert.equal(quoteFor("Já o recibo nº 0042 tem total de R$ 37,50, referente a 3 unidades de café torrado de 500 g a R$ 12,50 cada"), "Total: R$ 37,50");
  assert.equal(quoteFor("O item comprado foi café torrado de 500 g"), "Item: Café torrado 500 g");
});

test("sourceLetter takes the badge letter from the site or the document", () => {
  assert.equal(sourceLetter({ uri: "https://web.dev/animations", domain: "web.dev", title: "Animations" }), "W");
  assert.equal(sourceLetter({ uri: "https://emilkowal.ski/a", domain: "emilkowal.ski", title: "Great" }), "E");
  assert.equal(sourceLetter({ uri: "doc:", title: '"guia.pdf", página 2' }), "G");
  assert.equal(sourceLetter({ uri: "", title: "" }), "?");
});

test("a cited line gives its own source, quoting the document even when the answer is in another language", () => {
  const passages = [
    { fileName: "a.pdf", page: 11, lineStart: 1, lineNumbers: [1, 2, 3], text: "Agent Skills\nSkills are modular packages of capability that an agent loads when needed.\nStart with a single agent." },
  ];
  const text = 'São pacotes modulares ["a.pdf", página 11, linha 2]. Comece simples ["a.pdf", página 11, linha 3].';
  const sources = documentCitationSources(text, { passages });
  assert.deepEqual(sources.map((s) => [s.index, s.page, s.line]), [[1, 11, 2], [2, 11, 3]]);
  assert.match(sources[0].quote, /^Skills are modular packages/);
  assert.equal(sources[1].quote, "Start with a single agent.");
  assert.deepEqual(splitCitations(text, sources).filter((p) => p.source).map((p) => p.source.line), [2, 3]);
  assert.equal(citedPlace(sources[1], "Comece simples").quote, "Start with a single agent.");
  assert.deepEqual(withDocumentCitations(text, sources).length, 2);
});

test("a source saved without a line still answers a citation with one", () => {
  const saved = [{ index: 1, uri: "doc:a.pdf#11", fileName: "a.pdf", page: 11 }];
  assert.equal(withDocumentCitations('x ["a.pdf", página 11, linha 2]', saved).length, 1);
});

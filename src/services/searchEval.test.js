import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { buildSearchIndexes, runSearchCase } from "./searchEval.js";
import { isLongSet } from "../lib/ragDocuments.js";

const dir = new URL("../../evals/search-docs/", import.meta.url);
const docs = Object.fromEntries(readdirSync(dir).map((name) => [name, readFileSync(new URL(name, dir), "utf8")]));
const { cases } = JSON.parse(readFileSync(new URL("../../evals/search-cases.json", import.meta.url), "utf8"));

test("os 20 casos de busca têm o trecho esperado no documento, em um conjunto longo", async () => {
  const indexes = await buildSearchIndexes(docs);
  assert.equal(cases.length, 20);
  assert.equal(isLongSet(indexes), true);
  for (const c of cases) {
    const ix = indexes.find((i) => i.chunks[0].fileName === c.file);
    assert.ok(ix.chunks.some((chunk) => chunk.text.includes(c.expect)), `${c.id}: ${c.expect}`);
  }
});

test("um caso compara a ordem das palavras com a do Decisions", async () => {
  const indexes = await buildSearchIndexes(docs);
  const rank = async ({ chunks }) => chunks.map((chunk) => (chunk.text.includes(cases[0].expect) ? 0.99 : 0.1));
  assert.equal((await runSearchCase(indexes, cases[0], rank)).ranked, true);
  assert.equal((await runSearchCase(indexes, cases[0], async () => null)).ranked, null, "sem resposta não conta como acerto");
});

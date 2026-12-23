import { test } from "node:test";
import assert from "node:assert/strict";
import { CHUNK_TARGET_CHARS, chunkPages, estimateTokens } from "./ragChunks.js";

test("uma página curta vira um trecho com origem e confiança média", async () => {
  const chunks = await chunkPages([
    { source: { fileName: "contrato.pdf", page: 2 }, origin: "ocr", lines: [{ text: "Cláusula 1", score: 0.9 }, { text: "Prazo de 30 dias", score: 0.7 }] },
  ]);
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].fileName, "contrato.pdf");
  assert.equal(chunks[0].page, 2);
  assert.equal(chunks[0].origin, "ocr");
  assert.equal(chunks[0].text, "Cláusula 1\nPrazo de 30 dias");
  assert.ok(Math.abs(chunks[0].confidence - 0.8) < 1e-9);
});

test("linhas nunca são cortadas e o trecho fecha antes de passar do alvo", async () => {
  const longLine = "x".repeat(CHUNK_TARGET_CHARS - 10);
  const chunks = await chunkPages([
    { source: { fileName: "a.pdf", page: 1 }, origin: "text", lines: [{ text: longLine }, { text: "y".repeat(50) }] },
  ]);
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].text, longLine);
  assert.equal(chunks[1].text, "y".repeat(50));
});

test("trecho sem pontuação de OCR tem confiança nula", async () => {
  const [chunk] = await chunkPages([{ source: { fileName: "nota.txt" }, origin: "text", lines: [{ text: "Olá" }] }]);
  assert.equal(chunk.confidence, null);
  assert.equal(chunk.page, null);
});

test("linhas vazias são ignoradas e ids são únicos", async () => {
  const chunks = await chunkPages([
    { source: { fileName: "a.pdf", page: 1 }, lines: [{ text: "  " }, { text: "um" }] },
    { source: { fileName: "a.pdf", page: 2 }, lines: [{ text: "dois" }] },
  ]);
  assert.deepEqual(chunks.map((c) => c.text), ["um", "dois"]);
  assert.equal(new Set(chunks.map((c) => c.id)).size, 2);
});

test("estimativa de tokens usa cerca de 4 caracteres por token", async () => {
  assert.equal(estimateTokens("abcd"), 1);
  assert.equal(estimateTokens(""), 0);
});

test("cada trecho guarda a primeira e a última linha da página", async () => {
  const chunks = await chunkPages(
    [{ source: { fileName: "a.pdf", page: 1 }, origin: "ocr", lines: [
      { text: "primeira" }, { text: "" }, { text: "segunda" }, { text: "terceira" },
    ] }],
    { targetChars: 1000 }
  );
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].lineStart, 1);
  assert.equal(chunks[0].lineEnd, 4);
});

test("vários trechos da mesma página mantêm linhas e confiança certas", async () => {
  const lines = [{ text: "a".repeat(40), score: 1 }, { text: "" }, { text: "b".repeat(40), score: 0.5 }, { text: "c".repeat(40), score: 0 }];
  const chunks = await chunkPages([{ source: { fileName: "a.pdf", page: 1 }, lines }], { targetChars: 50 });
  assert.deepEqual(
    chunks.map((c) => [c.lineStart, c.lineEnd, c.confidence]),
    [[1, 1, 1], [3, 3, 0.5], [4, 4, 0]]
  );
});

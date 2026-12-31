import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDocumentIndex } from "./ragDocuments.js";
import { buildRewritePrompt, cleanSearchTerms, documentSample, needsRewrite, passagesWithRewrite } from "./ragRewrite.js";

const pages = [
  {
    source: { fileName: "contract.pdf", page: 1 },
    origin: "ocr",
    lines: [
      { text: "The delivery term is 30 calendar days.", score: 0.97 },
      { text: "A late payment penalty of 10% per month applies.", score: 0.95 },
    ],
  },
  {
    source: { fileName: "contract.pdf", page: 2 },
    origin: "ocr",
    lines: [{ text: "The competent court is in São Paulo.", score: 0.91 }],
  },
];

const indexOf = async () => [await buildDocumentIndex(pages)];

test("needsRewrite: true only when no chunk matches the question", async () => {
  const indexes = await indexOf();
  assert.equal(needsRewrite(indexes, "What is the delivery term?"), false);
  assert.equal(needsRewrite(indexes, "How much does it cost per month?"), false); // "month" matches
  assert.equal(needsRewrite(indexes, "Quanto custa a assinatura?"), true);
});

test("needsRewrite: a named page the document has is not a miss; no words is not a miss", async () => {
  const indexes = await indexOf();
  assert.equal(needsRewrite(indexes, "Resuma a segunda página"), false);
  assert.equal(needsRewrite(indexes, "Resuma a décima página"), true);
  assert.equal(needsRewrite(indexes, ""), false);
  assert.equal(needsRewrite([], "anything"), false);
});

test("needsRewrite: a miss in one of several documents is not a miss", async () => {
  const other = await buildDocumentIndex([{ source: { fileName: "lease.pdf", page: 1 }, origin: "ocr", lines: [{ text: "Rent is due monthly.", score: 0.9 }] }]);
  const indexes = [await buildDocumentIndex(pages), other];
  assert.equal(needsRewrite(indexes, "rent due"), false);
  assert.equal(needsRewrite(indexes, "warranty deposit"), true);
});

test("cleanSearchTerms: first line, no markup, bounded", () => {
  assert.equal(cleanSearchTerms("  penalty \"late payment\" monthly\nexplanation here"), "penalty late payment monthly");
  assert.equal(cleanSearchTerms("Search words: **preço mensal** assinatura"), "preço mensal assinatura");
  assert.equal(cleanSearchTerms(""), "");
  assert.equal(cleanSearchTerms(undefined), "");
  assert.ok(cleanSearchTerms("palavra ".repeat(100)).length <= 200);
});

test("buildRewritePrompt: includes the last two earlier questions and the document sample", () => {
  const prompt = buildRewritePrompt({
    question: "e o prazo disso?",
    recentQuestions: ["q1", "q2", "q3"],
    sample: "The delivery term...",
  });
  assert.ok(prompt.includes("Question: e o prazo disso?"));
  assert.ok(prompt.includes("- q2") && prompt.includes("- q3") && !prompt.includes("- q1"));
  assert.ok(prompt.includes("The delivery term..."));
  assert.ok(prompt.endsWith("Search words:"));
});

test("documentSample: first text of the first document, cut", async () => {
  const indexes = await indexOf();
  assert.ok(documentSample(indexes).startsWith("The delivery term"));
  assert.equal(documentSample([]), "");
});

test("passagesWithRewrite: no rewrite when the search finds something", async () => {
  const indexes = await indexOf();
  let calls = 0;
  const rewrite = async () => { calls += 1; return "x"; };
  const passages = await passagesWithRewrite({ indexes, question: "delivery term", rewrite });
  assert.equal(calls, 0);
  assert.ok(passages[0].text.includes("delivery term"));
});

test("passagesWithRewrite: an empty search uses the rewritten words when they find something", async () => {
  const indexes = await indexOf();
  const seen = [];
  const rewrite = async (args) => { seen.push(args); return "late payment penalty"; };
  const passages = await passagesWithRewrite({
    indexes,
    question: "E a multa?",
    recentQuestions: ["Quanto é o atraso?"],
    rewrite,
  });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].question, "E a multa?");
  assert.ok(seen[0].sample.startsWith("The delivery term"));
  assert.ok(passages[0].text.includes("late payment penalty"));
});

test("passagesWithRewrite: rewritten words that also find nothing keep the question's own fallback", async () => {
  const indexes = await indexOf();
  const rewrite = async () => "zzz qqq";
  const passages = await passagesWithRewrite({ indexes, question: "Quais as limitações?", rewrite });
  // Fallback: the start of the document (no page named).
  assert.ok(passages.length > 0);
  assert.equal(passages[0].where, "página 1");
});

test("passagesWithRewrite: a rewrite that throws is ignored", async () => {
  const indexes = await indexOf();
  const rewrite = async () => { throw new Error("offline"); };
  const passages = await passagesWithRewrite({ indexes, question: "Quanto custa?", rewrite });
  assert.ok(passages.length > 0);
});

test("passagesWithRewrite: no rewrite function means no call and the usual result", async () => {
  const indexes = await indexOf();
  const passages = await passagesWithRewrite({ indexes, question: "Quanto custa?" });
  assert.ok(passages.length > 0);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { readableExcerpt } from "./citationView.js";

test("readableExcerpt: table rows lose their pipes and read as text", () => {
  const excerpt = "Goal: Verify the skill produces correct outputs. | - | Automatic | workflow execution\n- | 2 | clarifying | questions only";
  const out = readableExcerpt(excerpt, "Verify the skill produces correct outputs");
  assert.ok(!out.includes("|"), out);
  assert.match(out, /Verify the skill produces correct outputs/);
});

test("readableExcerpt: shows the sentence that backs the claim, not its neighbours", () => {
  const excerpt = "pergunta feita no teste. O compilador alcançou uma aceleração média de 10,7 vezes nos programas.\nLinha complementar com explicações adicionais sobre o mesmo assunto.";
  const out = readableExcerpt(excerpt, "aceleração média de 10,7 vezes");
  assert.match(out, /aceleração média de 10,7 vezes/);
  assert.ok(!out.includes("pergunta feita"), out);
  assert.ok(!out.includes("Linha complementar"), out);
});

test("readableExcerpt: broken lines are joined into one paragraph", () => {
  const excerpt = "The skill-creator skill - available in Claude.ai via plugin directory or\ndownload for Claude Code - can help you build.";
  const out = readableExcerpt(excerpt, "skill-creator");
  assert.ok(!out.includes("\n"), out);
});

test("readableExcerpt: empty excerpt gives an empty text", () => {
  assert.equal(readableExcerpt("", "claim"), "");
  assert.equal(readableExcerpt(null, "claim"), "");
});

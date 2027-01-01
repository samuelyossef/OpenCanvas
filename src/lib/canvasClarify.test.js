import { test } from "node:test";
import assert from "node:assert/strict";
import { CANVAS_CLARIFY_RULE } from "./canvasClarify.js";

test("a regra pede uma pergunta por vez e documento null enquanto a pergunta não for respondida", () => {
  assert.match(CANVAS_CLARIFY_RULE, /única pergunta/);
  assert.match(CANVAS_CLARIFY_RULE, /"documento": null/);
  assert.match(CANVAS_CLARIFY_RULE, /pediu para você decidir/);
});

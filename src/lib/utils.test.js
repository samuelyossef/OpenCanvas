import test from "node:test";
import assert from "node:assert/strict";
import { selectGeminiTextModel } from "./utils.js";

test("no modo Auto, a complexidade do Decisions vale a partir de 0,75 de confiança", () => {
  const label = (complexityConfidence) =>
    selectGeminiTextModel("Auto", "oi", false, false, false, false, { complexityScore: 2, complexityConfidence }).resolvedLabel;
  assert.doesNotMatch(label(0.74), /Decisions/);
  assert.match(label(0.75), /Decisions/);
});

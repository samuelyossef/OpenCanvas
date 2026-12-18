import test from "node:test";
import assert from "node:assert/strict";

import { buildDecisionsText } from "./decisionsInput.js";

test("returns the trimmed prompt when there are no attachments", () => {
  assert.equal(buildDecisionsText("  Oi  ", []), "Oi");
});

test("lists attachment names after the prompt", () => {
  assert.equal(
    buildDecisionsText("Resuma", ["Relatorio.pdf", "foto.png"]),
    "Resuma\n[Arquivos anexados: Relatorio.pdf, foto.png]"
  );
});

test("asks for an evaluation when only attachments are sent", () => {
  assert.equal(buildDecisionsText("", ["Building Effective AI Agents.pdf"]), "Avalie os arquivos anexados.\n[Arquivos anexados: Building Effective AI Agents.pdf]");
});

test("returns an empty string when there is neither prompt nor attachment", () => {
  assert.equal(buildDecisionsText("   ", []), "");
  assert.equal(buildDecisionsText("", [undefined, ""]), "");
});

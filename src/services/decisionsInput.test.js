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

test("leva as duas últimas mensagens da pessoa como contexto, antes do pedido atual", () => {
  const text = buildDecisionsText("agora em tabela", [], ["antiga", "Compare os planos", "  ", "e os preços?"]);
  assert.match(text, /context only/);
  assert.doesNotMatch(text, /antiga/);
  assert.ok(text.indexOf("Compare os planos") < text.indexOf("e os preços?"));
  assert.ok(text.endsWith("Current request:\nagora em tabela"));
});

test("corta mensagens anteriores longas, e sem pedido não há entrada", () => {
  assert.ok(buildDecisionsText("ok", [], ["x".repeat(5000)]).length < 700);
  assert.equal(buildDecisionsText("", [], ["antes"]), "");
});

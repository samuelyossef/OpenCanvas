import test from "node:test";
import assert from "node:assert/strict";

import { NO_RESPONSE_TEXT } from "../config/constants.js";
import { canvasDocumentFromReply } from "./canvasTurn.js";

test("devolve o documento da resposta, sem espaços nas pontas", () => {
  assert.equal(canvasDocumentFromReply("  # Plano\n\nSemana 1  \n"), "# Plano\n\nSemana 1");
});

test("resposta vazia ou só com espaços não é documento", () => {
  assert.equal(canvasDocumentFromReply(""), null);
  assert.equal(canvasDocumentFromReply("   \n"), null);
  assert.equal(canvasDocumentFromReply(undefined), null);
  assert.equal(canvasDocumentFromReply(null), null);
});

test("o texto genérico de falha do serviço não substitui o documento", () => {
  assert.equal(canvasDocumentFromReply(NO_RESPONSE_TEXT), null);
});

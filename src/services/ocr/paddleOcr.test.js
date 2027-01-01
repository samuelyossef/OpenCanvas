import { test } from "node:test";
import assert from "node:assert/strict";
import { ortWasmDir } from "./paddleOcr.js";

test("ortWasmDir serves the WASM files from the app's ort folder", () => {
  assert.equal(ortWasmDir("/"), "/ort/");
  assert.equal(ortWasmDir(undefined), "/ort/");
  assert.equal(ortWasmDir("/app"), "/app/ort/");
  assert.equal(ortWasmDir("/app/"), "/app/ort/");
});

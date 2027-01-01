import { test } from "node:test";
import assert from "node:assert/strict";
import { buildComposioCallbackUrl, readComposioReturn, stripComposioReturn } from "./composioReturn.js";

test("buildComposioCallbackUrl adds the app slug and keeps the current page", () => {
  const url = buildComposioCallbackUrl("https://app.example/?chat=1", "gmail");
  assert.equal(readComposioReturn(url), "gmail");
  assert.ok(url.startsWith("https://app.example/?"));
  assert.ok(url.includes("chat=1"));
});

test("readComposioReturn ignores pages without a valid marker", () => {
  assert.equal(readComposioReturn("https://app.example/"), null);
  assert.equal(readComposioReturn("https://app.example/?composio_return="), null);
  assert.equal(readComposioReturn("https://app.example/?composio_return=../x"), null);
  assert.equal(readComposioReturn("not a url"), null);
});

test("stripComposioReturn removes only the marker", () => {
  const url = buildComposioCallbackUrl("https://app.example/?chat=1", "github");
  const stripped = stripComposioReturn(url);
  assert.equal(readComposioReturn(stripped), null);
  assert.equal(new URL(stripped).searchParams.get("chat"), "1");
});

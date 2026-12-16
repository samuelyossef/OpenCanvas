import { test } from "node:test";
import assert from "node:assert/strict";
import { buildModelFields, buildProvider, normalizeSlugs, DEFAULT_ROUTING } from "./openrouterRouting.js";

test("normalizeSlugs remove vazios e duplicados", () => {
  assert.deepEqual(normalizeSlugs(" a, b ,a,, c "), ["a", "b", "c"]);
});

test("buildModelFields envia models só quando há fallbacks, sem repetir o principal", () => {
  assert.deepEqual(buildModelFields({ model: "m1", fallbacks: [] }), { model: "m1" });
  assert.deepEqual(buildModelFields({ model: "m1", fallbacks: ["m1", "m2", "m2"] }), { model: "m1", models: ["m1", "m2"] });
});

test("order tem precedência e impede sort no provider", () => {
  const p = buildProvider({ ...DEFAULT_ROUTING, sort: "price", order: ["openai", "azure"] }, { chat: true });
  assert.deepEqual(p.order, ["openai", "azure"]);
  assert.equal(p.sort, undefined);
});

test("partition none aparece só para chat com vários modelos", () => {
  const r = { ...DEFAULT_ROUTING, sort: "latency", partition: "none" };
  assert.deepEqual(buildProvider(r, { chat: true, models: ["a", "b"] }).sort, { by: "latency", partition: "none" });
  assert.equal(buildProvider(r, { chat: true, models: ["a"] }).sort, "latency");
  assert.equal(buildProvider(r, { chat: false, models: ["a", "b"] }).sort, "latency");
});

test("max_price e require_parameters ficam fora de imagem e voz", () => {
  const r = { ...DEFAULT_ROUTING, requireParameters: true, maxPrice: { prompt: "0.5", completion: "", image: "", request: "" } };
  const chat = buildProvider(r, { chat: true });
  assert.equal(chat.require_parameters, true);
  assert.deepEqual(chat.max_price, { prompt: 0.5 });
  const other = buildProvider(r, { chat: false });
  assert.equal(other.require_parameters, undefined);
  assert.equal(other.max_price, undefined);
});

test("only e ignore são normalizados e allow_fallbacks padrão é verdadeiro", () => {
  const p = buildProvider({ ...DEFAULT_ROUTING, only: "x, y,x", ignore: ["z"] }, { chat: true });
  assert.deepEqual(p.only, ["x", "y"]);
  assert.deepEqual(p.ignore, ["z"]);
  assert.equal(p.allow_fallbacks, true);
});

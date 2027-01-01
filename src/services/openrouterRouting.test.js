import { test } from "node:test";
import assert from "node:assert/strict";
import { buildModelFields, buildProvider, normalizeSlugs, DEFAULT_ROUTING, runWithModelFallback } from "./openrouterRouting.js";

test("normalizeSlugs removes empties and duplicates", () => {
  assert.deepEqual(normalizeSlugs(" a, b ,a,, c "), ["a", "b", "c"]);
});

test("buildModelFields sends models only when there are fallbacks, without repeating the primary", () => {
  assert.deepEqual(buildModelFields({ model: "m1", fallbacks: [] }), { model: "m1" });
  assert.deepEqual(buildModelFields({ model: "m1", fallbacks: ["m1", "m2", "m2"] }), { model: "m1", models: ["m1", "m2"] });
});

test("order takes precedence and blocks sort on the provider", () => {
  const p = buildProvider({ ...DEFAULT_ROUTING, sort: "price", order: ["openai", "azure"] }, { chat: true });
  assert.deepEqual(p.order, ["openai", "azure"]);
  assert.equal(p.sort, undefined);
});

test("partition none appears only for chat with several models", () => {
  const r = { ...DEFAULT_ROUTING, sort: "latency", partition: "none" };
  assert.deepEqual(buildProvider(r, { chat: true, models: ["a", "b"] }).sort, { by: "latency", partition: "none" });
  assert.equal(buildProvider(r, { chat: true, models: ["a"] }).sort, "latency");
  assert.equal(buildProvider(r, { chat: false, models: ["a", "b"] }).sort, "latency");
});

test("max_price and require_parameters stay out of image and voice", () => {
  const r = { ...DEFAULT_ROUTING, requireParameters: true, maxPrice: { prompt: "0.5", completion: "", image: "", request: "" } };
  const chat = buildProvider(r, { chat: true });
  assert.equal(chat.require_parameters, true);
  assert.deepEqual(chat.max_price, { prompt: 0.5 });
  const other = buildProvider(r, { chat: false });
  assert.equal(other.require_parameters, undefined);
  assert.equal(other.max_price, undefined);
});

test("only and ignore are normalized and allow_fallbacks defaults to true", () => {
  const p = buildProvider({ ...DEFAULT_ROUTING, only: "x, y,x", ignore: ["z"] }, { chat: true });
  assert.deepEqual(p.only, ["x", "y"]);
  assert.deepEqual(p.ignore, ["z"]);
  assert.equal(p.allow_fallbacks, true);
});

test("buildModelFields limits to 3 unique fallbacks without repeating the primary", () => {
  assert.deepEqual(
    buildModelFields({ model: "m", fallbacks: ["a", "b", "c", "d", "e", "a", "m"] }),
    { model: "m", models: ["m", "a", "b", "c"] },
  );
});

test("data_collection, zdr and allow_fallbacks are serialized", () => {
  const p = buildProvider({ ...DEFAULT_ROUTING, dataCollection: "deny", zdr: true, allowFallbacks: false }, { chat: true });
  assert.equal(p.data_collection, "deny");
  assert.equal(p.zdr, true);
  assert.equal(p.allow_fallbacks, false);
  const permissive = buildProvider({ ...DEFAULT_ROUTING, dataCollection: "allow", zdr: false }, { chat: true });
  assert.equal(permissive.data_collection, undefined);
  assert.equal(permissive.zdr, undefined);
  assert.equal(permissive.allow_fallbacks, true);
});

test("order also suppresses sort when partition is none", () => {
  const p = buildProvider({ ...DEFAULT_ROUTING, sort: "latency", partition: "none", order: ["openai"] }, { chat: true, models: ["a", "b"] });
  assert.deepEqual(p.order, ["openai"]);
  assert.equal(p.sort, undefined);
});

test("runWithModelFallback returns the exact request result and the attempts", async () => {
  const marker = { id: "resposta" };
  const outcome = await runWithModelFallback({
    modelIds: ["m1"],
    request: async () => marker,
  });
  assert.equal(outcome.result, marker);
  assert.equal(outcome.model, "m1");
  assert.deepEqual(outcome.attempts, ["m1"]);
});

test("runWithModelFallback skips incompatible models before calling request", async () => {
  const requested = [];
  const outcome = await runWithModelFallback({
    modelIds: ["no", "yes"],
    isCompatible: (id) => id === "yes",
    request: async (id) => {
      requested.push(id);
      return "ok";
    },
  });
  assert.deepEqual(requested, ["yes"]);
  assert.deepEqual(outcome.attempts, ["yes"]);
  assert.equal(outcome.model, "yes");
});

test("runWithModelFallback with no compatible candidates throws and does not call request", async () => {
  let called = 0;
  await assert.rejects(
    () => runWithModelFallback({ modelIds: ["a"], isCompatible: () => false, request: async () => { called += 1; } }),
    /compatible/i,
  );
  assert.equal(called, 0);
});

test("runWithModelFallback tries the next candidate on 429 and returns the success", async () => {
  const err429 = Object.assign(new Error("rate limited"), { status: 429 });
  const requested = [];
  const outcome = await runWithModelFallback({
    modelIds: ["m1", "m2", "m3"],
    request: async (id) => {
      requested.push(id);
      if (id !== "m3") throw err429;
      return "recuperou";
    },
  });
  assert.equal(outcome.result, "recuperou");
  assert.equal(outcome.model, "m3");
  assert.deepEqual(outcome.attempts, ["m1", "m2", "m3"]);
});

test("runWithModelFallback propagates 401 without trying the next model", async () => {
  const err401 = Object.assign(new Error("unauthorized"), { status: 401 });
  const requested = [];
  await assert.rejects(
    () =>
      runWithModelFallback({
        modelIds: ["m1", "m2"],
        request: async (id) => {
          requested.push(id);
          throw err401;
        },
      }),
    (err) => err === err401,
  );
  assert.deepEqual(requested, ["m1"]);
});

test("runWithModelFallback propagates AbortError without trying the next model", async () => {
  const abort = new Error("aborted");
  abort.name = "AbortError";
  const requested = [];
  await assert.rejects(
    () =>
      runWithModelFallback({
        modelIds: ["m1", "m2"],
        request: async (id) => {
          requested.push(id);
          throw abort;
        },
      }),
    (err) => err === abort,
  );
  assert.deepEqual(requested, ["m1"]);
});

test("runWithModelFallback retries on 5xx and other retryable codes", async () => {
  for (const status of [400, 402, 403, 404, 408, 409, 413, 422, 500, 502, 503]) {
    const requested = [];
    const outcome = await runWithModelFallback({
      modelIds: ["m1", "m2"],
      request: async (id) => {
        requested.push(id);
        if (id === "m1") throw Object.assign(new Error("falha"), { status });
        return "ok";
      },
    });
    assert.equal(outcome.result, "ok", `status ${status} deveria tentar o próximo`);
    assert.deepEqual(requested, ["m1", "m2"]);
  }
});

test("runWithModelFallback stops on a non-retryable error (e.g., 418)", async () => {
  const requested = [];
  const err418 = Object.assign(new Error("teapot"), { status: 418 });
  await assert.rejects(
    () =>
      runWithModelFallback({
        modelIds: ["m1", "m2"],
        request: async (id) => {
          requested.push(id);
          throw err418;
        },
      }),
    (err) => err === err418,
  );
  assert.deepEqual(requested, ["m1"]);
});

test("runWithModelFallback throws the last error when nothing works", async () => {
  const err1 = Object.assign(new Error("e1"), { status: 429 });
  const err2 = Object.assign(new Error("e2"), { status: 500 });
  const errors = [err1, err2];
  await assert.rejects(
    () =>
      runWithModelFallback({
        modelIds: ["m1", "m2"],
        request: async () => {
          throw errors.shift();
        },
      }),
    (err) => err === err2,
  );
});

test("runWithModelFallback without isCompatible tries all candidates until one works", async () => {
  const requested = [];
  const outcome = await runWithModelFallback({
    modelIds: ["a", "b"],
    request: async (id) => {
      requested.push(id);
      if (id === "a") throw Object.assign(new Error("rate limited"), { status: 429 });
      return "ok";
    },
  });
  assert.deepEqual(requested, ["a", "b"]);
  assert.equal(outcome.result, "ok");
});

test("runWithModelFallback stops the chain when an error asks to stop", async () => {
  const tried = [];
  const stop = Object.assign(new Error("rate limited twice"), { status: 429, stopFallback: true });
  const seen = [];
  await assert.rejects(
    runWithModelFallback({
      modelIds: ["a", "b", "c"],
      request: async (id) => {
        tried.push(id);
        throw id === "a" ? Object.assign(new Error("first"), { status: 429 }) : stop;
      },
      onAttempt: (event) => seen.push(event),
    }),
    (err) => err === stop
  );
  assert.deepEqual(tried, ["a", "b"]);
  assert.equal(seen.at(-1).nextCandidate, null);
});

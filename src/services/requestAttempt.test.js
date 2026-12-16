// Tempo limite por tentativa e troca para o modelo reserva. Sem rede: fetch simulado.
import test from "node:test";
import assert from "node:assert/strict";
import { fetchWithAttemptTimeout, isNetworkFailure, sendWithReserve } from "./requestAttempt.js";
import { runWithModelFallback } from "./openrouterRouting.js";

// fetch que rejeita como o navegador faz em queda de conexão.
const rejectingFetch = async () => {
  throw new TypeError("Failed to fetch");
};

// fetch que nunca responde, a não ser que o signal seja abortado.
const hangingFetch = (_url, init = {}) =>
  new Promise((_resolve, reject) => {
    init.signal?.addEventListener("abort", () => {
      const abort = new Error("aborted");
      abort.name = "AbortError";
      reject(abort);
    });
  });

const okResponse = (status = 200) => new Response("{}", { status });

test("fetch que rejeita vira falha de rede elegível", async () => {
  await assert.rejects(
    fetchWithAttemptTimeout(rejectingFetch, "https://x", {}, { timeoutMs: 1000 }),
    (err) => err.name === "TypeError" && isNetworkFailure(err)
  );
});

test("fetch que trava é interrompido pelo tempo limite", async () => {
  const started = Date.now();
  await assert.rejects(
    fetchWithAttemptTimeout(hangingFetch, "https://x", {}, { timeoutMs: 50 }),
    (err) => err.code === "ATTEMPT_TIMEOUT" && err.name === "TimeoutError" && isNetworkFailure(err)
  );
  assert.ok(Date.now() - started < 1000, "não pode esperar o tempo todo");
});

test("cancelamento do usuário não vira falha elegível", async () => {
  const controller = new AbortController();
  const pending = fetchWithAttemptTimeout(hangingFetch, "https://x", {}, { signal: controller.signal, timeoutMs: 5000 });
  controller.abort();
  await assert.rejects(pending, (err) => err.name === "AbortError" && !isNetworkFailure(err));
});

test("cancelamento antes de começar não chama o fetch", async () => {
  const controller = new AbortController();
  controller.abort();
  let called = false;
  await assert.rejects(
    fetchWithAttemptTimeout(async () => (called = true), "https://x", {}, { signal: controller.signal }),
    (err) => err.name === "AbortError"
  );
  assert.equal(called, false);
});

test("resposta com status HTTP chega ao chamador sem ser alterada", async () => {
  const res = await fetchWithAttemptTimeout(async () => okResponse(401), "https://x", {}, { timeoutMs: 1000 });
  assert.equal(res.status, 401);
});

test("Gemini: falha de rede passa ao reserva e registra o motivo", async () => {
  const calls = [];
  const events = [];
  const send = async (model) => {
    calls.push(model);
    if (model === "gemini-4-hydrogen") return fetchWithAttemptTimeout(rejectingFetch, "https://x", {}, { timeoutMs: 1000 });
    return okResponse(200);
  };
  const out = await sendWithReserve({
    send,
    model: "gemini-4-hydrogen",
    reserve: "gemini-3-flash-preview",
    reserveStatuses: [403, 404, 429, 503],
    onFallback: (e) => events.push(e),
  });
  assert.deepEqual(calls, ["gemini-4-hydrogen", "gemini-3-flash-preview"]);
  assert.equal(out.model, "gemini-3-flash-preview");
  assert.equal(out.response.status, 200);
  assert.deepEqual(events, [{ modelo: "gemini-4-hydrogen", reserva: "gemini-3-flash-preview", motivo: "falha de rede" }]);
});

test("Gemini: modelo travado passa ao reserva depois do tempo limite", async () => {
  const send = async (model) =>
    model === "gemini-4-hydrogen"
      ? fetchWithAttemptTimeout(hangingFetch, "https://x", {}, { timeoutMs: 50 })
      : okResponse(200);
  const events = [];
  const out = await sendWithReserve({
    send,
    model: "gemini-4-hydrogen",
    reserve: "gemini-3-flash-preview",
    reserveStatuses: [503],
    onFallback: (e) => events.push(e),
  });
  assert.equal(out.model, "gemini-3-flash-preview");
  assert.equal(events[0].motivo, "tempo esgotado");
});

test("Gemini: 503 continua passando ao reserva, como antes", async () => {
  const send = async (model) => okResponse(model === "a" ? 503 : 200);
  const out = await sendWithReserve({ send, model: "a", reserve: "b", reserveStatuses: [403, 404, 429, 503] });
  assert.equal(out.model, "b");
  assert.equal(out.response.status, 200);
});

test("Gemini: 401 não troca de modelo nem tenta o reserva", async () => {
  const calls = [];
  const send = async (model) => {
    calls.push(model);
    return okResponse(401);
  };
  const out = await sendWithReserve({ send, model: "a", reserve: "b", reserveStatuses: [403, 404, 429, 503] });
  assert.deepEqual(calls, ["a"]);
  assert.equal(out.response.status, 401);
});

test("Gemini: cancelamento do usuário não tenta o reserva", async () => {
  const calls = [];
  const controller = new AbortController();
  const send = (model) => {
    calls.push(model);
    return fetchWithAttemptTimeout(hangingFetch, "https://x", {}, { signal: controller.signal, timeoutMs: 5000 });
  };
  const pending = sendWithReserve({ send, model: "a", reserve: "b", reserveStatuses: [503] });
  controller.abort();
  await assert.rejects(pending, (err) => err.name === "AbortError");
  assert.deepEqual(calls, ["a"]);
});

test("Gemini: sem reserva diferente, a falha de rede é repassada", async () => {
  await assert.rejects(
    sendWithReserve({ send: rejectingFetch, model: "a", reserve: "a", reserveStatuses: [503] }),
    (err) => err.name === "TypeError"
  );
});

test("OpenRouter: tentativa travada passa ao próximo modelo", async () => {
  const seen = [];
  const { model } = await runWithModelFallback({
    modelIds: ["m1", "m2"],
    request: async (id) => {
      seen.push(id);
      if (id === "m1") return fetchWithAttemptTimeout(hangingFetch, "https://x", {}, { timeoutMs: 50 });
      return okResponse(200);
    },
  });
  assert.deepEqual(seen, ["m1", "m2"]);
  assert.equal(model, "m2");
});

test("OpenRouter: falha de rede passa ao próximo modelo; 401 para a cadeia", async () => {
  const seen = [];
  const { model } = await runWithModelFallback({
    modelIds: ["m1", "m2"],
    request: async (id) => {
      seen.push(id);
      if (id === "m1") return fetchWithAttemptTimeout(rejectingFetch, "https://x", {}, { timeoutMs: 1000 });
      return okResponse(200);
    },
  });
  assert.equal(model, "m2");
  assert.deepEqual(seen, ["m1", "m2"]);

  const seen401 = [];
  await assert.rejects(
    runWithModelFallback({
      modelIds: ["m1", "m2"],
      request: async (id) => {
        seen401.push(id);
        const err = new Error("401");
        err.status = 401;
        throw err;
      },
    }),
    (err) => err.status === 401
  );
  assert.deepEqual(seen401, ["m1"]);
});

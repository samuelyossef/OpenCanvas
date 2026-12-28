import { test } from "node:test";
import assert from "node:assert/strict";
import { handleNvidia, NVIDIA_BASE_URL } from "./nvidiaHandler.js";

const okFetch = (calls, body = "{\"data\":[]}") => async (url, init) => {
  calls.push({ url, init });
  return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
};

test("lists models with the key in a bearer header, not in the URL", async () => {
  const calls = [];
  const out = await handleNvidia(
    { method: "GET", headers: { "x-nvidia-api-key": "nvapi-abc" }, query: { path: "models" } },
    { fetchImpl: okFetch(calls) },
  );
  assert.equal(out.status, 200);
  assert.equal(calls[0].url, `${NVIDIA_BASE_URL}/models`);
  assert.equal(calls[0].url.includes("nvapi-abc"), false);
  assert.equal(calls[0].init.headers.Authorization, "Bearer nvapi-abc");
  assert.equal(calls[0].init.body, undefined);
});

test("forwards chat completions with the body unchanged", async () => {
  const calls = [];
  const body = JSON.stringify({ model: "nvidia/x", messages: [{ role: "user", content: "oi" }] });
  const out = await handleNvidia(
    { method: "POST", headers: { "X-NVIDIA-API-KEY": "k" }, body, query: { path: "chat/completions" } },
    { fetchImpl: okFetch(calls, "{\"choices\":[]}") },
  );
  assert.equal(out.text, "{\"choices\":[]}");
  assert.equal(calls[0].url, `${NVIDIA_BASE_URL}/chat/completions`);
  assert.equal(calls[0].init.body, body);
  assert.equal(calls[0].init.headers["Content-Type"], "application/json");
});

test("refuses routes it does not forward", async () => {
  const out = await handleNvidia({ method: "GET", headers: { "x-nvidia-api-key": "k" }, query: { path: "files" } }, { fetchImpl: okFetch([]) });
  assert.equal(out.status, 404);
});

test("needs a key before calling upstream", async () => {
  const calls = [];
  const out = await handleNvidia({ method: "GET", headers: {}, query: { path: "models" } }, { fetchImpl: okFetch(calls) });
  assert.equal(out.status, 401);
  assert.equal(calls.length, 0);
});

test("refuses an empty chat body", async () => {
  const calls = [];
  const out = await handleNvidia(
    { method: "POST", headers: { "x-nvidia-api-key": "k" }, body: "", query: { path: "chat/completions" } },
    { fetchImpl: okFetch(calls) },
  );
  assert.equal(out.status, 400);
  assert.equal(calls.length, 0);
});

test("reports an unreachable upstream as 502 without the key", async () => {
  const out = await handleNvidia(
    { method: "GET", headers: { "x-nvidia-api-key": "secret-key" }, query: { path: "models" } },
    { fetchImpl: async () => { throw new TypeError("fetch failed for secret-key"); } },
  );
  assert.equal(out.status, 502);
  assert.equal(out.text.includes("secret-key"), false);
});

test("answers 502 when the upstream body is cut off mid-read", async () => {
  const broken = new Response(new ReadableStream({ pull(c) { c.error(new TypeError("socket reset")); } }), { status: 200 });
  const out = await handleNvidia(
    { method: "POST", headers: { "x-nvidia-api-key": "k" }, body: "{}", query: { path: "chat/completions" } },
    { fetchImpl: async () => broken },
  );
  assert.equal(out.status, 502);
  assert.equal(out.contentType, "application/json");
});

test("answers 504 when the upstream never finishes", async () => {
  const out = await handleNvidia(
    { method: "GET", headers: { "x-nvidia-api-key": "k" }, query: { path: "models" } },
    {
      timeoutMs: 20,
      // A ref'd timer keeps the test process alive until the abort arrives; the cap fails the test if it never does.
      fetchImpl: (url, init) => new Promise((_, reject) => {
        const cap = setTimeout(() => reject(new Error("never aborted")), 2000);
        init.signal.addEventListener("abort", () => {
          clearTimeout(cap);
          reject(init.signal.reason);
        });
      }),
    },
  );
  assert.equal(out.status, 504);
});

test("passes upstream errors through with their status", async () => {
  const out = await handleNvidia(
    { method: "GET", headers: { "x-nvidia-api-key": "k" }, query: { path: "models" } },
    { fetchImpl: async () => new Response("{\"error\":\"bad key\"}", { status: 401, headers: { "content-type": "application/json" } }) },
  );
  assert.equal(out.status, 401);
  assert.equal(out.text, "{\"error\":\"bad key\"}");
});

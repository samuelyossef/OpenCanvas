// Tests for Gemini API 429 errors (image) and the fallback rule. No network.
import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeGeminiQuotaError,
  cleanGeminiErrorMessage,
  formatRetryWait,
  geminiQuotaErrorFrom,
  GeminiQuotaError,
  shouldTryFallbackModel,
} from "./geminiQuota.js";

// Corpo real recebido do Google (plano gratuito, limit: 0, gemini-3.1-flash-image).
const REAL_429 = JSON.stringify({
  error: {
    code: 429,
    message:
      "You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit. \n* Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_input_token_count, limit: 0, model: gemini-3.1-flash-image, description: Generate content input tokens per minute limit exceeded on Free Tier.\n* Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0, model: gemini-3.1-flash-image, description: Generate content requests per day limit exceeded on Free Tier.\nPlease retry in 17h24m27.821476891s.",
    status: "RESOURCE_EXHAUSTED",
    details: [
      { "@type": "type.googleapis.com/google.rpc.Help", links: [] },
      {
        "@type": "type.googleapis.com/google.rpc.QuotaFailure",
        violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", quotaDimensions: { model: "gemini-3.1-flash-image" } }],
      },
      { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "62667s" },
    ],
  },
});

test("429 with limit 0 on the free plan becomes an error with no retry and no JSON", () => {
  const info = analyzeGeminiQuotaError(429, REAL_429, "gemini-nano-banana-3");
  assert.equal(info.limitZero, true);
  assert.equal(info.freeTier, true);
  assert.equal(info.model, "gemini-3.1-flash-image");
  assert.equal(info.retryAfterSeconds, 62667);
  assert.match(info.message, /não tem cota para gerar imagens/);
  assert.match(info.message, /Ative o faturamento/);
  assert.match(info.message, /OpenRouter/);
  assert.doesNotMatch(info.message, /\{|"error"|RESOURCE_EXHAUSTED/);

  const err = geminiQuotaErrorFrom(429, REAL_429);
  assert.ok(err instanceof GeminiQuotaError);
  assert.equal(err.code, "quota");
  assert.equal(err.status, 429);
  assert.equal(err.noRetry, true);
});

test("429 with positive quota indicates a wait and may try the fallback model", () => {
  const body = JSON.stringify({
    error: { message: "Quota exceeded for metric: requests per minute, limit: 10, model: gemini-3.1-flash-image. Please retry in 42.5s." },
  });
  const info = analyzeGeminiQuotaError(429, body);
  assert.equal(info.limitZero, false);
  assert.equal(info.retryAfterSeconds, 43);
  assert.match(info.message, /cerca de 43 s/);
  assert.equal(shouldTryFallbackModel({ quota: info, hasFallback: true }), true);
});

test("wait comes from the message when there is no RetryInfo", () => {
  const body = JSON.stringify({ error: { message: "Quota exceeded limit: 0. Please retry in 2h5m3s." } });
  assert.equal(analyzeGeminiQuotaError(429, body).retryAfterSeconds, 7503);
});

test("only 429 is treated as quota", () => {
  assert.equal(analyzeGeminiQuotaError(500, REAL_429), null);
  assert.equal(analyzeGeminiQuotaError(404, "{}"), null);
  assert.equal(geminiQuotaErrorFrom(400, REAL_429), null);
});

test("a non-JSON body still becomes a quota message", () => {
  const info = analyzeGeminiQuotaError(429, "Resource has been exhausted (limit: 0)", "gemini-x");
  assert.equal(info.limitZero, true);
  assert.equal(info.model, "gemini-x");
});

test("limit 0 is not confused with limit 10 or 0.5", () => {
  assert.equal(analyzeGeminiQuotaError(429, "limit: 10").limitZero, false);
  assert.equal(analyzeGeminiQuotaError(429, "limit: 0.5").limitZero, false);
});

test("fallback rule: limit 0 never retries on the fallback model", () => {
  const zero = analyzeGeminiQuotaError(429, REAL_429);
  assert.equal(shouldTryFallbackModel({ quota: zero, hasFallback: true }), false);
  assert.equal(shouldTryFallbackModel({ quota: null, hasFallback: true }), true);
  assert.equal(shouldTryFallbackModel({ quota: null, hasFallback: false }), false);
});

test("cleanGeminiErrorMessage strips the JSON from common errors", () => {
  const body = JSON.stringify({ error: { message: "Invalid argument: prompt vazio\nmais detalhes" } });
  assert.equal(cleanGeminiErrorMessage(body), "Invalid argument: prompt vazio");
  assert.equal(cleanGeminiErrorMessage("texto puro"), "texto puro");
});

test("formatRetryWait picks the right unit", () => {
  assert.equal(formatRetryWait(62667), "17 h");
  assert.equal(formatRetryWait(300), "5 min");
  assert.equal(formatRetryWait(12), "12 s");
  assert.equal(formatRetryWait(0), "");
});

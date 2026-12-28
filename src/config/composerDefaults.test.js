import { test } from "node:test";
import assert from "node:assert/strict";
import { composerDefaults, pickChatModel, pickImageModel } from "./composerDefaults.js";

const base = {
  provider: "gemini",
  hasOpenRouterKey: false,
  orChatModel: "",
  geminiChatModel: "Auto",
  geminiImageModel: "gemini-nano-banana-3",
};

test("composer starts on the chat model saved in Settings, not always on Auto", () => {
  const d = composerDefaults({ ...base, geminiChatModel: "Pro" });
  assert.equal(d.model, "Pro");
  assert.equal(d.provider, "gemini");
});

test("an unknown saved chat model falls back to Auto", () => {
  assert.equal(pickChatModel("modelo-que-nao-existe"), "Auto");
  assert.equal(pickChatModel("Lite"), "Lite");
});

test("image default comes from the saved preference", () => {
  assert.equal(composerDefaults({ ...base, geminiImageModel: "gemini-3.1-flash-image" }).imageModel, "gemini-3.1-flash-image");
  assert.equal(pickImageModel("nope"), "gemini-nano-banana-3");
});

test("OpenRouter with a saved key shows its primary chat model", () => {
  const d = composerDefaults({ ...base, provider: "openrouter", hasOpenRouterKey: true, orChatModel: "openai/gpt-x" });
  assert.equal(d.provider, "openrouter");
  assert.equal(d.model, "openai/gpt-x");
});

test("OpenRouter without a key shows the Gemini model, the same one the send uses", () => {
  const d = composerDefaults({ ...base, provider: "openrouter", hasOpenRouterKey: false, orChatModel: "openai/gpt-x", geminiChatModel: "Flash" });
  assert.equal(d.provider, "openrouter");
  assert.equal(d.model, "Flash");
});

test("NVIDIA shows its saved model only with a key; otherwise the Gemini list", () => {
  const withKey = composerDefaults({ ...base, provider: "nvidia", hasNvidiaKey: true, nvidiaChatModel: "nvidia/x" });
  assert.equal(withKey.provider, "nvidia");
  assert.equal(withKey.model, "nvidia/x");

  const noKey = composerDefaults({ ...base, provider: "nvidia", hasNvidiaKey: false, nvidiaChatModel: "nvidia/x" });
  assert.equal(noKey.model, pickChatModel("Auto"));

  const noModel = composerDefaults({ ...base, provider: "nvidia", hasNvidiaKey: true, nvidiaChatModel: "" });
  assert.equal(noModel.model, "");
});

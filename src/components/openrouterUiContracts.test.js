import test from "node:test";
import assert from "node:assert/strict";

const {
  FUNCTION_TABS,
  eligible,
  addFallback,
  moveFallback,
  partitionAllowed,
  loadedAtText,
  speechOptions,
  shouldApply,
  missingModelIds,
} = await import("./openrouterUiContracts.js");

const model = (id, { outputs = [], speech = null } = {}) => ({
  id,
  name: id,
  description: "",
  inputModalities: ["text"],
  outputModalities: outputs,
  supportedParameters: [],
  pricing: {},
  speech,
});

test("five tabs in the order chat, canvas, image, speech, decisions — no embedding/reranking/video", () => {
  assert.deepEqual(
    FUNCTION_TABS.map((tab) => tab.id),
    ["chat", "canvas", "image", "speech", "decisions"],
  );
});

test("eligibility per function: the full catalog never releases an incompatible model", () => {
  const textModel = model("texto", { outputs: ["text"] });
  const imageModel = model("imagem", { outputs: ["image"] });
  const speechModel = model("fala", { outputs: ["speech"] });
  const decisionsModel = model("decisor", { outputs: ["decisions"] });

  assert.equal(eligible("chat", textModel), true);
  assert.equal(eligible("chat", imageModel), false);
  assert.equal(eligible("canvas", textModel), true);
  assert.equal(eligible("canvas", decisionsModel), false);
  assert.equal(eligible("image", imageModel), true);
  assert.equal(eligible("image", textModel), false);
  assert.equal(eligible("speech", speechModel), true);
  assert.equal(eligible("speech", textModel), false);
  assert.equal(eligible("decisions", decisionsModel), true);
  assert.equal(eligible("decisions", textModel), false);
  assert.equal(eligible("chat", null), false);
});

test("missing descriptors can be route evidence; an explicit incompatible descriptor excludes", () => {
  // Without declared outputs (a dedicated catalog without the field): eligible as route evidence.
  assert.equal(eligible("image", model("misterio", { outputs: [] })), true);
  assert.equal(eligible("speech", model("misterio", { outputs: [] })), true);
  // An explicit incompatible descriptor is excluded even coming from a dedicated catalog.
  assert.equal(eligible("image", model("so-texto", { outputs: ["text"] })), false);
  assert.equal(eligible("speech", model("so-imagem", { outputs: ["image"] })), false);
});

test("adding a fallback blocks duplicates, the primary, and the maximum of three", () => {
  assert.deepEqual(addFallback([], "b", "a"), ["b"]);
  assert.deepEqual(addFallback(["b"], "b", "a"), ["b"], "duplicates are ignored");
  assert.deepEqual(addFallback(["b"], "a", "a"), ["b"], "the primary never becomes a fallback");
  assert.deepEqual(addFallback(["b", "c", "d"], "e", "a"), ["b", "c", "d"], "maximum of three");
  assert.deepEqual(addFallback(null, "b", "a"), ["b"]);
});

test("moving up/down returns the expected persisted order and ignores bounds", () => {
  assert.deepEqual(moveFallback(["b", "c", "d"], 0, -1), ["b", "c", "d"], "the first does not move up");
  assert.deepEqual(moveFallback(["b", "c", "d"], 2, 1), ["b", "c", "d"], "the last does not move down");
  assert.deepEqual(moveFallback(["b", "c", "d"], 0, 1), ["c", "b", "d"]);
  assert.deepEqual(moveFallback(["b", "c", "d"], 2, -1), ["b", "d", "c"]);
  assert.deepEqual(moveFallback(undefined, 0, 1), []);
});

test("the none partition is only offered for Chat/Canvas with sorting and more than one model", () => {
  assert.equal(partitionAllowed({ tab: "chat", sort: "price", fallbackCount: 2 }), true);
  assert.equal(partitionAllowed({ tab: "canvas", sort: "latency", fallbackCount: 1 }), true);
  assert.equal(partitionAllowed({ tab: "chat", sort: null, fallbackCount: 2 }), false);
  assert.equal(partitionAllowed({ tab: "chat", sort: "price", fallbackCount: 0 }), false);
  assert.equal(partitionAllowed({ tab: "image", sort: "price", fallbackCount: 2 }), false);
  assert.equal(partitionAllowed({ tab: "speech", sort: "price", fallbackCount: 2 }), false);
  assert.equal(partitionAllowed({ tab: "decisions", sort: "price", fallbackCount: 2 }), false);
});

test("loadedAt is derived from the metadata and not saved; absent or invalid shows nothing", () => {
  const at = new Date("2026-12-16T12:34:56Z");
  const text = loadedAtText({ loadedAt: at.toISOString() });
  assert.match(text, /catálogo atualizado/i);
  assert.match(text, /12:34|09:34/);
  assert.equal(loadedAtText({}), "");
  assert.equal(loadedAtText(null), "");
  assert.equal(loadedAtText({ loadedAt: "não é data" }), "");
});

test("voice consumes only voiceValues/responseFormatValues from the normalized descriptor", () => {
  const announced = model("fala", {
    outputs: ["speech"],
    speech: { voiceValues: ["alloy", "nova"], responseFormatValues: ["mp3", "pcm"] },
  });
  assert.deepEqual(speechOptions(announced), { voices: ["alloy", "nova"], formats: ["mp3", "pcm"] });

  const withoutDescriptor = model("mudo", { outputs: ["speech"] });
  assert.deepEqual(speechOptions(withoutDescriptor), { voices: [], formats: [] }, "no fixed mp3/pcm lists");

  // The old shape (supported_parameters.voices / enums) is not consumed.
  const oldShape = model("antigo", {
    outputs: ["speech"],
    speech: null,
  });
  oldShape.speech = undefined;
  oldShape.supported_parameters = { voices: ["x"], response_format: { enum: ["mp3"] } };
  assert.deepEqual(speechOptions(oldShape), { voices: [], formats: [] });
});

test("a stale request response is not applied", () => {
  assert.equal(shouldApply(3, 3), true);
  assert.equal(shouldApply(2, 3), false, "an old response from one tab does not overwrite a newer one");
});

test("a saved primary or fallback missing from the loaded catalog is marked unavailable", () => {
  const catalog = [model("a"), model("b")];
  assert.deepEqual(missingModelIds(catalog, ["a", "x", "b", "y"]), ["x", "y"]);
  assert.deepEqual(missingModelIds(catalog, ["a"]), [], "present is not marked");
  // Catalog not loaded yet: nothing is unavailable (unknown ≠ missing).
  assert.deepEqual(missingModelIds([], ["a", "x"]), []);
  assert.deepEqual(missingModelIds(null, ["a"]), []);
  assert.deepEqual(missingModelIds(catalog, []), []);
  assert.deepEqual(missingModelIds(catalog, [null, "", "x"]), ["x"], "empties are ignored");
});

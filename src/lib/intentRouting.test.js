import test from "node:test";
import assert from "node:assert/strict";
import { isDataVisualRequest, shouldGenerateImage } from "./intentRouting.js";

const chartPhrases = [
  "gere um gráfico de barras das vendas",
  "faça um gráfico de pizza",
  "crie uma tabela com os custos",
  "desenhe um gráfico de linha da receita",
  "mostre a receita em barras",
  "Crie uma tabela de comparação",
];

for (const phrase of chartPhrases) {
  test(`chart/table request stays in chat: "${phrase}"`, () => {
    assert.equal(isDataVisualRequest(phrase), true);
    assert.equal(
      shouldGenerateImage({ promptText: phrase, decisionIntent: "image", intentConfidence: 0.95 }),
      false
    );
    assert.equal(shouldGenerateImage({ promptText: phrase }), false);
  });
}

const imagePhrases = [
  "gere uma imagem de um gato",
  "desenhe um castelo na neblina",
  "crie uma ilustração para o post",
  "faça uma foto realista de uma praia",
  "desenhe uma imagem de um gráfico estilizado",
  "desenhe uma pizza",
  "desenhe um prato de pizza",
];

for (const phrase of imagePhrases) {
  test(`image request goes to image: "${phrase}"`, () => {
    assert.equal(shouldGenerateImage({ promptText: phrase }), true);
  });
}

test("image button always generates an image, even for a chart prompt", () => {
  assert.equal(shouldGenerateImage({ promptText: "gráfico de pizza", imageMode: true }), true);
});

test("Decisions image intent with high confidence still generates an image when not a chart", () => {
  assert.equal(
    shouldGenerateImage({ promptText: "um cachorro de chapéu", decisionIntent: "image", intentConfidence: 0.9 }),
    true
  );
  assert.equal(
    shouldGenerateImage({ promptText: "um cachorro de chapéu", decisionIntent: "image", intentConfidence: 0.5 }),
    false
  );
});

test("research or search turns off the Decisions image route", () => {
  assert.equal(
    shouldGenerateImage({ promptText: "um cachorro", decisionIntent: "image", intentConfidence: 0.9, search: true }),
    false
  );
});

test("plain chat prompts do not generate images", () => {
  assert.equal(shouldGenerateImage({ promptText: "explique o que é inflação" }), false);
});

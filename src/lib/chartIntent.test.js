import test from "node:test";
import assert from "node:assert/strict";
import { allowsChartInChat, isChartRequest, isSummaryRequest, removeChartBlocks } from "./chartIntent.js";

const chartFence = '```chart\n{"type":"bar","title":"Vendas","xKey":"mes","series":["valor"],"data":[{"mes":"Jan","valor":10}]}\n```';

test("isChartRequest reconhece pedidos de gráfico e não confunde com tabela", () => {
  assert.equal(isChartRequest("gere um gráfico de barras das vendas"), true);
  assert.equal(isChartRequest("faça um gráfico de pizza"), true);
  assert.equal(isChartRequest("mostre a receita em barras"), true);
  assert.equal(isChartRequest("crie uma tabela com os custos"), false);
  assert.equal(isChartRequest("resuma o documento"), false);
});

test("isChartRequest reconhece pedidos em inglês", () => {
  assert.equal(isChartRequest("plot the sales by month"), true);
  assert.equal(isChartRequest("show me a graph of revenue"), true);
  assert.equal(isChartRequest("make a pie chart of the costs"), true);
  assert.equal(isChartRequest("list the costs"), false);
});

test("isSummaryRequest cobre resumos e anexo sem pergunta", () => {
  assert.equal(isSummaryRequest(""), true);
  assert.equal(isSummaryRequest("   "), true);
  assert.equal(isSummaryRequest("faça um resumo em 5 linhas"), true);
  assert.equal(isSummaryRequest("quais produtos vendem mais?"), false);
});

test("allowsChartInChat: sem pedido, resumo e perguntas gerais ficam sem gráfico", () => {
  assert.equal(allowsChartInChat({ promptText: "quanto custa um iPhone?" }), false);
  assert.equal(allowsChartInChat({ promptText: "faça um resumo dos números", files: [{ name: "dados.json" }] }), false);
  assert.equal(allowsChartInChat({ promptText: "" }), false);
});

test("allowsChartInChat: pedido explícito sempre libera", () => {
  assert.equal(allowsChartInChat({ promptText: "gere um gráfico de linha da receita" }), true);
  assert.equal(allowsChartInChat({ promptText: "faça um gráfico da planilha", files: [{ name: "vendas.xlsx" }] }), true);
});

test("allowsChartInChat: planilha no chat normal sem pedido não vira gráfico", () => {
  assert.equal(allowsChartInChat({ promptText: "compare os valores", files: [{ name: "vendas.csv" }] }), false);
  assert.equal(allowsChartInChat({ promptText: "compare os valores", files: [{ name: "vendas.xlsx" }] }), false);
});

test("allowsChartInChat: dados JSON ou XML com pergunta de análise podem ter gráfico", () => {
  assert.equal(allowsChartInChat({ promptText: "qual mês vendeu mais?", files: [{ name: "vendas.json" }] }), true);
  assert.equal(allowsChartInChat({ promptText: "qual mês vendeu mais?", files: [{ name: "vendas.XML" }] }), true);
  assert.equal(allowsChartInChat({ promptText: "faça um resumo", files: [{ name: "vendas.json" }] }), false);
});

test("removeChartBlocks tira o bloco de gráfico e mantém o resto", () => {
  const text = `Antes\n${chartFence}\nDepois`;
  assert.equal(removeChartBlocks(text), "Antes\nDepois");
});

test("removeChartBlocks mantém código comum e JSON que não é gráfico", () => {
  const code = '```js\nconsole.log(1)\n```';
  const json = '```json\n{"nome":"Ana"}\n```';
  assert.equal(removeChartBlocks(code), code);
  assert.equal(removeChartBlocks(json), json);
});

test("removeChartBlocks mantém bloco sem fechamento", () => {
  const open = "texto\n```chart\n{\"type\":";
  assert.equal(removeChartBlocks(open), open);
});

test("allowsChartInChat: uma análise profunda pode trazer gráfico, mesmo com planilha", () => {
  assert.equal(allowsChartInChat({ promptText: "faça uma análise profunda", files: [{ name: "vendas.xlsx" }], deepAnalysis: true }), true);
  assert.equal(allowsChartInChat({ promptText: "faça uma análise profunda", files: [{ name: "vendas.xlsx" }] }), false);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { cellNumber, parseCsvLine, spreadsheetSummary, SUMMARY_MIN_ROWS } from "./spreadsheetSummary.js";

function bigSheet(rows) {
  const lines = ["Regiao,Produto,Quantidade,Total"];
  for (let i = 0; i < rows; i += 1) {
    const regiao = ["Norte", "Sul", "Sudeste"][i % 3];
    lines.push(`${regiao},Plano ${i % 2},${(i % 5) + 1},${(((i % 5) + 1) * 10).toFixed(2)}`);
  }
  return lines.join("\n");
}

test("parseCsvLine lê aspas e vírgulas dentro de célula", () => {
  assert.deepEqual(parseCsvLine('a,"b, c","d ""e"""'), ["a", "b, c", 'd "e"']);
});

test("cellNumber aceita ponto e vírgula decimal, e recusa texto", () => {
  assert.equal(cellNumber("1234.5"), 1234.5);
  assert.equal(cellNumber("12,5"), 12.5);
  assert.equal(cellNumber("abc"), null);
  assert.equal(cellNumber(""), null);
});

test("planilha pequena não gera resumo", () => {
  assert.equal(spreadsheetSummary(`## Planilha: Vendas\n${bigSheet(10)}`), "");
});

test("planilha grande: soma e grupos saem de todas as linhas", () => {
  const rows = SUMMARY_MIN_ROWS + 100; // 300 linhas de dados
  const text = `## Planilha: Vendas\n${bigSheet(rows)}`;
  const out = spreadsheetSummary(text);
  assert.match(out, /Aba "Vendas": 300 linhas\./);
  // Quantidade: ciclo de 1 a 5 em 300 linhas = 60 * 15 = 900
  assert.match(out, /Quantidade: soma 900,/);
  assert.match(out, /Por Regiao:/);
  assert.match(out, /- Sul: 100 linhas/);
});

test("CSV simples vira uma aba só", () => {
  const out = spreadsheetSummary(bigSheet(250), { singleSheet: true });
  assert.match(out, /Aba "arquivo": 250 linhas\./);
});

test("o resumo respeita o limite de caracteres", () => {
  const out = spreadsheetSummary(`## Planilha: Vendas\n${bigSheet(300)}`, { maxChars: 120 });
  assert.ok(out.length <= 121);
});

test("colunas de mês ou código não são somadas, e os grupos vêm em ordem", () => {
  const lines = ["Filial,Mes,Receita"];
  for (let i = 0; i < 240; i += 1) lines.push(`Filial ${(i % 3) + 1},${(i % 12) + 1},${(i % 3 + 1) * 100}`);
  const out = spreadsheetSummary(`## Planilha: Vendas\n${lines.join("\n")}`);
  assert.doesNotMatch(out, /Mes: soma/);
  assert.match(out, /Receita: soma/);
  assert.match(out, /- Filial 1: 80 linhas, Receita 8000/);
  assert.ok(out.indexOf("Filial 1:") < out.indexOf("Filial 2:") && out.indexOf("Filial 2:") < out.indexOf("Filial 3:"));
});

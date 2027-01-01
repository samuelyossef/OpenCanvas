import { test } from "node:test";
import assert from "node:assert/strict";
import { detectOperation, sheetQueryNote } from "./sheetQuery.js";

function sheet(rows) {
  const lines = ["Filial,Mes,Receita,Custo"];
  for (let i = 0; i < rows; i += 1) lines.push(`Filial ${(i % 4) + 1},${(i % 12) + 1},${(i % 4 + 1) * 100 + (i % 7)},${(i % 4 + 1) * 10}`);
  return `## Planilha: Vendas\n${lines.join("\n")}`;
}

test("detectOperation reconhece a operação pela palavra", () => {
  assert.equal(detectOperation("Qual o total de vendas?"), "sum");
  assert.equal(detectOperation("Qual a média de custo?"), "avg");
  assert.equal(detectOperation("Quantas linhas da Filial 2?"), "count");
  assert.equal(detectOperation("Quem é a Filial 2?"), null);
});

test("soma de uma medida filtrada por valor de texto, sobre todas as linhas", () => {
  const text = sheet(300);
  const out = sheetQueryNote(text, "Qual a receita total da Filial 2?");
  assert.match(out, /soma de Receita na aba "Vendas" \(Filial = Filial 2\): 15227 \(75 valores\)\./);
});

test("contagem por valor de texto", () => {
  const out = sheetQueryNote(sheet(300), "Quantas linhas tem a Filial 3?");
  assert.match(out, /Contagem na aba "Vendas" \(Filial = Filial 3\): 75 linhas\./);
});

test("sem medida nomeada ou sem operação, não responde", () => {
  assert.equal(sheetQueryNote(sheet(300), "Qual a receita da Filial 2?"), "");
  assert.equal(sheetQueryNote(sheet(300), "Fale sobre a Filial 2."), "");
  assert.equal(sheetQueryNote(sheet(300), "Qual o total de Pizza?"), "");
});

test("planilha pequena não gera consulta", () => {
  assert.equal(sheetQueryNote(sheet(10), "Qual a receita total da Filial 2?"), "");
});

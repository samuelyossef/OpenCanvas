import { test } from "node:test";
import assert from "node:assert/strict";
import { citationGroups, citationState, claimKey } from "./citationCheck.js";
import { claimBefore } from "./citationView.js";

const web = (index, excerpt) => ({ index, uri: `https://s${index}.com`, ...(excerpt ? { excerpt } : {}) });

test("uma frase com a sua fonte vira um par; fontes da mesma frase são julgadas juntas", () => {
  const groups = citationGroups("O prazo de entrega é de 30 dias [1][2]. A multa é de 10% ao mês [3].", [
    web(1, "Prazo: 30 dias."),
    web(2, "Entrega em até 30 dias."),
    web(3, "Multa de 10% ao mês."),
  ]);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].sources, [1, 2]);
  assert.match(groups[0].passage, /Prazo: 30 dias[\s\S]*Entrega em até 30/);
  assert.equal(groups[0].complete, true);
  assert.deepEqual(groups[1].sources, [3]);
});

test("fonte sem trecho não tem o que conferir; ao lado de outra, o par fica incompleto", () => {
  const [alone] = citationGroups("O prazo de entrega é de 30 dias [1].", [web(1)]);
  assert.equal(alone.passage, null);
  const [mixed] = citationGroups("O prazo de entrega é de 30 dias [1][2].", [web(1), web(2, "30 dias")]);
  assert.equal(mixed.passage, "30 dias");
  assert.equal(mixed.complete, false);
});

test("documento: vai o texto da página que foi lida, não só o começo guardado na fonte", () => {
  const source = { index: 1, uri: "doc:a.pdf#2", fileName: "a.pdf", page: 2, excerpt: "Começo da página." };
  const passages = [
    { fileName: "a.pdf", page: 1, text: "Outra página." },
    { fileName: "a.pdf", page: 2, text: "Começo da página. " + "x ".repeat(900) + "A garantia é de 24 meses." },
  ];
  const [group] = citationGroups('A garantia do produto é de 24 meses ["a.pdf", página 2].', [source], passages);
  assert.match(group.passage, /garantia é de 24 meses/);
  assert.doesNotMatch(group.passage, /Outra página/);
});

test("sem fontes ou sem citações não há pares", () => {
  assert.deepEqual(citationGroups("Sem citação.", [web(1, "x")]), []);
  assert.deepEqual(citationGroups("Com [1].", []), []);
});

test("o estado é achado pela frase que o cartão mostra: item de lista, negrito e célula de tabela", () => {
  const checks = [
    { claim: claimKey("O prazo de entrega é de 30 dias"), sources: [1], state: "confirmed" },
    { claim: claimKey("| Sul | Receita de 6.750 reais"), sources: [2], state: "notFound" },
  ];
  const line = "- O **prazo** de entrega é de 30 dias [1]";
  assert.equal(citationState(checks, 1, claimBefore(line.slice(2), line.length - 5)), "confirmed");
  assert.equal(citationState(checks, 2, "Receita de 6.750 reais"), "notFound");
  assert.equal(citationState(checks, 1, "Outra frase qualquer"), "unchecked");
  assert.equal(citationState(checks, 2, "O prazo de entrega é de 30 dias"), "unchecked", "outra fonte");
  assert.equal(citationState(checks, 2, "reais"), "unchecked", "pedaço curto não identifica a frase");
});

test("fontes juntas não se cortam: a segunda entra inteira; se precisar cortar, não vira alarme", () => {
  const long = "texto de enchimento ".repeat(300);
  const [two] = citationGroups("O prazo de entrega é de 30 dias [1][2].", [web(1, long), web(2, "Prazo de 30 dias.")]);
  assert.match(two.passage, /Prazo de 30 dias/);
  assert.equal(two.complete, true);
  const many = [1, 2, 3, 4, 5].map((i) => web(i, `${long} fim ${i}`));
  const [five] = citationGroups("O prazo de entrega é de 30 dias [1][2][3][4][5].", many);
  assert.equal(five.complete, false);
  assert.ok(five.passage.length <= 12100);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { AGENT_SKILLS, pickIntentSkill } from "./agents.js";

const ids = (prompt, enabled) => pickIntentSkill(prompt, enabled)?.id ?? null;

test("each skill has a unique id, slug and SKILL.md with frontmatter", () => {
  const seen = new Set();
  for (const skill of AGENT_SKILLS) {
    assert.ok(!seen.has(skill.id), `duplicate id ${skill.id}`);
    seen.add(skill.id);
    assert.match(skill.skillMd, /^---\nname: [a-z0-9-]+\ndescription: .+\n---/);
    assert.ok(skill.skillMd.includes(`name: ${skill.slug}`), `slug mismatch in ${skill.id}`);
  }
});

test("intent skills pick the matching skill for common requests", () => {
  assert.equal(ids("faça uma planilha de orçamento mensal"), "spreadsheet_builder");
  assert.equal(ids("escreva uma ata da reunião de ontem"), "formal_document");
  assert.equal(ids("crie uma apresentação sobre energia solar"), "presentation_outline");
  assert.equal(ids("revise este texto, por favor"), "proofreading");
  assert.equal(ids("traduza este parágrafo para o inglês"), "translation");
  assert.equal(ids("faça a conciliação bancária de janeiro"), "finance_accounting");
  assert.equal(ids("monte os lançamentos contábeis do fechamento"), "finance_accounting");
  assert.equal(ids("explique a variação orçamentária do trimestre"), "finance_accounting");
  assert.equal(ids("o que é um fluxo de caixa livre?"), "finance_accounting");
});

test("ordinary messages pick no intent skill", () => {
  assert.equal(ids("qual é a capital da França?"), null);
  assert.equal(ids("responda em inglês, por favor"), null);
  assert.equal(ids(""), null);
  assert.equal(ids(undefined), null);
});

test("disabled skills are never picked", () => {
  assert.equal(ids("faça uma planilha", { spreadsheet_builder: false }), null);
  assert.equal(ids("faça uma planilha", { spreadsheet_builder: true }), "spreadsheet_builder");
});

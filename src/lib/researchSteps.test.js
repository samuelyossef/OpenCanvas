import { test } from "node:test";
import assert from "node:assert/strict";
import { reduceResearchSteps, finishResearchSteps, agentStepToEntry } from "./researchSteps.js";

const t = (key, vars = {}) => `${key}${vars.count ?? ""}${vars.mode ?? ""}`;
const plan = { subquestions: [{ id: "q1", text: "preço do café" }, { id: "q2", text: "clima em Recife" }] };

test("plan and subquestion events become one step each, updated in place", () => {
  let steps = [];
  steps = reduceResearchSteps(steps, { type: "plan", plan }, t);
  steps = reduceResearchSteps(steps, { type: "workers", count: 2 }, t);
  steps = reduceResearchSteps(steps, { type: "subquestion", id: "q1", status: "done", plan }, t);
  steps = reduceResearchSteps(steps, { type: "subquestion", id: "q2", status: "failed", plan }, t);
  const byId = Object.fromEntries(steps.map((s) => [s.tool_call_id, s]));
  assert.equal(steps.length, 4);
  assert.equal(byId["sq:q1"].message, "preço do café");
  assert.equal(byId["sq:q1"].status, "done");
  assert.equal(byId["sq:q2"].status, "error");
  assert.match(byId.plan.output, /1\. preço do café/);
});

test("a repeated event updates the same step instead of adding one", () => {
  let steps = reduceResearchSteps([], { type: "workers", count: 2 }, t);
  steps = reduceResearchSteps(steps, { type: "workers", count: 3 }, t);
  assert.equal(steps.length, 1);
  assert.equal(steps[0].message, "research.step.workers3");
});

test("finish marks running steps as done, or error when the run failed", () => {
  const running = reduceResearchSteps([], { type: "synthesis" }, t);
  assert.equal(finishResearchSteps(running, true)[0].status, "done");
  assert.equal(finishResearchSteps(running, false)[0].status, "error");
});

test("unknown events leave the steps untouched", () => {
  const steps = [{ tool_call_id: "x", status: "done" }];
  assert.equal(reduceResearchSteps(steps, { type: "resume" }, t), steps);
});

test("ordinary chat steps map to entries with a category and running status", () => {
  const entry = agentStepToEntry({ type: "tool", label: "Executando ferramenta MCP: buscar()", detail: "{}" }, 2);
  assert.equal(entry.tool_call_id, "agent-2");
  assert.equal(entry.tool_category, "tool");
  assert.equal(entry.message, "Executando ferramenta MCP: buscar()");
  assert.equal(entry.status, "running");
  assert.equal(agentStepToEntry({ type: "route", label: "Modelo" }, 0).tool_category, "agent");
  assert.equal(agentStepToEntry({ type: "unknown", label: "x" }, 0).tool_category, "agent");
});

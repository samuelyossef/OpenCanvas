// Turns Deep Research events into the steps shown in the chat (ToolCallsSection).
// Pure: the translation function comes in as an argument, so it can be tested without the UI.

export const RESEARCH_CATEGORY = "research";

function upsert(steps, step) {
  const index = steps.findIndex((s) => s.tool_call_id === step.tool_call_id);
  if (index === -1) return [...steps, step];
  const next = steps.slice();
  next[index] = { ...steps[index], ...step };
  return next;
}

/** Returns the steps after one research event. Each event touches at most one step. */
export function reduceResearchSteps(steps, event, t) {
  switch (event?.type) {
    case "mode":
      return upsert(steps, {
        tool_call_id: "mode",
        tool_name: "mode",
        tool_category: RESEARCH_CATEGORY,
        message: t("research.step.mode", { mode: t(`research.mode.${event.mode}`) }),
        status: "done",
      });
    case "plan":
      return upsert(steps, {
        tool_call_id: "plan",
        tool_name: "plan",
        tool_category: RESEARCH_CATEGORY,
        message: t("research.step.plan", { count: event.plan.subquestions.length }),
        output: event.plan.subquestions.map((q, i) => `${i + 1}. ${q.text}`).join("\n"),
        status: "done",
      });
    case "workers":
      return upsert(steps, {
        tool_call_id: "workers",
        tool_name: "workers",
        tool_category: RESEARCH_CATEGORY,
        message: t("research.step.workers", { count: event.count }),
        status: "running",
      });
    case "subquestion": {
      const question = event.plan?.subquestions?.find((q) => q.id === event.id);
      return upsert(steps, {
        tool_call_id: `sq:${event.id}`,
        tool_name: "search",
        tool_category: "search",
        message: question?.text || event.id,
        status: event.status === "failed" ? "error" : "done",
      });
    }
    case "coverage":
      return upsert(steps, {
        tool_call_id: "coverage",
        tool_name: "coverage",
        tool_category: RESEARCH_CATEGORY,
        message: t("research.step.coverage"),
        output: event.missing > 0 ? t("research.step.coverageMissing", { count: event.missing }) : "",
        status: "done",
      });
    case "synthesis":
      return upsert(steps, {
        tool_call_id: "synthesis",
        tool_name: "synthesis",
        tool_category: RESEARCH_CATEGORY,
        message: t("research.progress.synthesis"),
        status: "running",
      });
    default:
      return steps;
  }
}

const AGENT_CATEGORY = {
  route: "agent",
  thought: "agent",
  skill: "skill",
  tool: "tool",
  governance: "agent",
};

/** One agent step from callGeminiTextAPI (route, skill, thought, tool) as a chat step. */
export function agentStepToEntry(step, index) {
  return {
    tool_call_id: `agent-${index}`,
    tool_name: step?.type || "step",
    tool_category: AGENT_CATEGORY[step?.type] || "agent",
    message: step?.label || step?.title || "",
    output: step?.detail,
    status: "running",
  };
}

/** Marks every step still running as finished (or as an error when the run failed). */
export function finishResearchSteps(steps, ok = true) {
  return steps.map((s) =>
    s.status === "running" ? { ...s, status: ok ? "done" : "error" } : s
  );
}

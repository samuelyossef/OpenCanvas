// A background task inside its chat answer: the steps, the request for approval and the controls.
import { ToolCallsSection } from "./ToolCallsSection";
import { ACTIVE_STATUSES, prettyArguments, toToolCalls } from "../services/agentTasks.js";
import { cn } from "../lib/utils";
import { t } from "../i18n";

const button = "cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium transition-colors";
const primary = cn(button, "bg-neutral-900 text-white hover:opacity-90");
const secondary = cn(button, "border border-neutral-200 text-neutral-700 hover:bg-neutral-100");

/** `onAction(type, decision)` with type "decide", "continue" or "cancel". */
export function AgentTaskCard({ task, onAction }) {
  const { status, pending, error, steps = [] } = task;
  return (
    <div className="mt-2 flex flex-col gap-2 text-[12px] text-neutral-700">
      <ToolCallsSection toolCalls={toToolCalls(steps, t("agents.searchStep"))} />

      {status !== "done" && (
        <p className="text-neutral-500" role="status">{t(`agents.status.${status}`)}</p>
      )}
      {error && <p className="text-red-700">{error}</p>}

      {status === "waiting_approval" && pending && (
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3">
          <p className="font-medium text-neutral-900">{t("agents.approvalTitle")}</p>
          {pending.actions.map((action, index) => (
            <div key={index} className="mt-2">
              <p className="font-medium">{action.args?.slug}</p>
              <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white p-2 text-[11px]">
                {prettyArguments(action.args?.arguments_json)}
              </pre>
            </div>
          ))}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={primary} onClick={() => onAction("decide", "approve")}>
              {t("agents.approve")}
            </button>
            <button type="button" className={secondary} onClick={() => onAction("decide", "reject")}>
              {t("agents.reject")}
            </button>
          </div>
        </div>
      )}

      <div className="flex gap-2">
        {["interrupted", "failed"].includes(status) && (
          <button type="button" className={primary} onClick={() => onAction("continue")}>{t("agents.continue")}</button>
        )}
        {[...ACTIVE_STATUSES, "waiting_approval", "interrupted"].includes(status) && (
          <button type="button" className={secondary} onClick={() => onAction("cancel")}>{t("agents.cancel")}</button>
        )}
      </div>
    </div>
  );
}

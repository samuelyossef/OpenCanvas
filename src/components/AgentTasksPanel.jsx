// "Agents" screen: tasks that run on the local server, also with this tab closed.
import { useCallback, useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { ToolCallsSection } from "./ToolCallsSection";
import {
  ACTIVE_STATUSES, cancelTask, continueTask, createTask, decideTask, deleteTask, getTask, listTasks,
  prettyArguments, toToolCalls,
} from "../services/agentTasks.js";
import { cn } from "../lib/utils";
import { t } from "../i18n";
import { useLanguage } from "../i18n/useLanguage.js";

const POLL_MS = 2000;
const ERRORS = ["offline", "missing_key", "invalid_task", "wrong_status"];
const errorText = (error) => t(`agents.err.${ERRORS.includes(error?.code) ? error.code : "generic"}`);
const button = "cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-default disabled:opacity-40";
const primary = cn(button, "bg-neutral-900 text-white hover:bg-neutral-700");
const secondary = cn(button, "bg-neutral-100 text-neutral-700 hover:bg-neutral-200");

export function AgentTasksPanel({ agentsMd }) {
  useLanguage();
  const [prompt, setPrompt] = useState("");
  const [tasks, setTasks] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setTasks(await listTasks());
      setDetail(selectedId ? await getTask(selectedId) : null);
      setError((current) => (current?.code === "offline" ? null : current));
    } catch (e) {
      setError(e);
    }
  }, [selectedId]);

  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  const act = async (run) => {
    setBusy(true);
    setError(null);
    try {
      await run();
      await load();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const submit = (event) => {
    event.preventDefault();
    if (!prompt.trim()) return;
    act(async () => {
      const { task } = await createTask(prompt.trim(), agentsMd);
      setPrompt("");
      setSelectedId(task.id);
    });
  };

  const task = detail?.task;

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-y-auto border-t border-neutral-100 bg-white">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-5 py-8 sm:px-8">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-neutral-900">{t("agents.title")}</h1>
          <p className="mt-0.5 text-xs text-neutral-500">{t("agents.subtitle")}</p>
        </div>

        {error && (
          <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-xs text-red-700">{errorText(error)}</p>
        )}

        <form onSubmit={submit} className="flex flex-col gap-2">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            maxLength={8000}
            placeholder={t("agents.placeholder")}
            aria-label={t("agents.placeholder")}
            className="w-full resize-y rounded-2xl border border-neutral-200 px-4 py-3 text-sm outline-none focus:border-neutral-900"
          />
          <button type="submit" disabled={busy || !prompt.trim()} className={cn(primary, "self-end")}>
            {t("agents.start")}
          </button>
        </form>

        {tasks.length === 0 && <p className="text-xs text-neutral-400">{t("agents.empty")}</p>}

        <ul className="flex flex-col gap-2">
          {tasks.map((item) => (
            <li key={item.id} className="rounded-2xl border border-neutral-200">
              <button
                type="button"
                onClick={() => setSelectedId((id) => (id === item.id ? null : item.id))}
                aria-expanded={selectedId === item.id}
                className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left"
              >
                <span className="truncate text-sm text-neutral-800">{item.prompt}</span>
                <span
                  className={cn(
                    "flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                    item.status === "waiting_approval" ? "bg-amber-100 text-amber-800" : "bg-neutral-100 text-neutral-600"
                  )}
                >
                  {ACTIVE_STATUSES.includes(item.status) && <Loader2 className="size-3 animate-spin" aria-hidden="true" />}
                  {t(`agents.status.${item.status}`)}
                </span>
              </button>

              {selectedId === item.id && task?.id === item.id && (
                <div className="flex flex-col gap-3 border-t border-neutral-100 px-4 py-3">
                  <p className="whitespace-pre-wrap text-xs text-neutral-600">{task.prompt}</p>
                  <ToolCallsSection toolCalls={toToolCalls(detail.steps, t("agents.searchStep"))} defaultExpanded />

                  {task.status === "waiting_approval" && task.pending && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3">
                      <p className="text-xs font-semibold text-amber-900">{t("agents.approvalTitle")}</p>
                      {task.pending.actions.map((action, index) => (
                        <div key={index} className="mt-2">
                          <p className="text-xs font-medium text-neutral-800">{action.args?.slug}</p>
                          <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-white p-2 text-[11px] text-neutral-700">
                            {prettyArguments(action.args?.arguments_json)}
                          </pre>
                        </div>
                      ))}
                      <div className="mt-3 flex gap-2">
                        {["approve", "reject"].map((decision) => (
                          <button
                            key={decision}
                            type="button"
                            disabled={busy}
                            className={decision === "approve" ? primary : secondary}
                            onClick={() =>
                              act(() => decideTask(task.id, task.pending.id, task.pending.actions.map(() => decision)))
                            }
                          >
                            {t(`agents.${decision}`)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {task.result && <p className="whitespace-pre-wrap text-sm text-neutral-800">{task.result}</p>}
                  {task.error && <p className="text-xs text-red-700">{task.error}</p>}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-neutral-400">
                      {t("agents.usage", { calls: task.calls, input: task.tokensIn, output: task.tokensOut, model: task.model })}
                    </span>
                    <div className="flex gap-2">
                      {["interrupted", "failed"].includes(task.status) && (
                        <button type="button" disabled={busy} className={primary} onClick={() => act(() => continueTask(task.id))}>
                          {t("agents.continue")}
                        </button>
                      )}
                      {["queued", "running", "waiting_approval", "interrupted"].includes(task.status) && (
                        <button type="button" disabled={busy} className={secondary} onClick={() => act(() => cancelTask(task.id))}>
                          {t("agents.cancel")}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        className={secondary}
                        aria-label={t("agents.delete")}
                        title={t("agents.delete")}
                        onClick={() => {
                          if (!window.confirm(t("agents.deleteConfirm"))) return;
                          act(async () => {
                            await deleteTask(task.id);
                            setSelectedId(null);
                          });
                        }}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

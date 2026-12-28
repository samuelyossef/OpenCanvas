// Keeps the chat answers of background tasks up to date, also for chats that are not on screen.
import { useCallback, useEffect, useRef } from "react";
import { cancelTask, continueTask, decideTask, getTask, LIVE_STATUSES, taskState } from "../services/agentTasks.js";
import { t } from "../i18n";

const POLL_MS = 2000;

const agentMessages = (chats) =>
  chats.flatMap((chat) => (chat.messages || []).filter((m) => m.agentTask).map((message) => ({ chatId: chat.id, message })));

export function useChatAgent(chats, updateChatById, notify) {
  const latest = useRef({ chats, notify });
  useEffect(() => {
    latest.current = { chats, notify };
  }, [chats, notify]);

  const patch = useCallback(
    (chatId, messageId, change) =>
      updateChatById(chatId, (prev) => ({
        ...prev,
        messages: (prev.messages || []).map((m) => (m.id === messageId ? { ...m, ...change(m) } : m)),
      })),
    [updateChatById]
  );

  /** Reads the task and writes it on the message, only when something changed. */
  const refresh = useCallback(
    async ({ chatId, message }) => {
      const before = message.agentTask;
      let detail;
      try {
        detail = await getTask(before.id);
      } catch (error) {
        // Offline keeps the card as it is; a deleted task stops being watched.
        if (error.code === "not_found") {
          patch(chatId, message.id, () => ({ agentTask: { ...before, status: "cancelled", pending: null } }));
        }
        return;
      }
      const next = taskState(detail);
      if (JSON.stringify(next) === JSON.stringify(before)) return;
      patch(chatId, message.id, (m) => ({ agentTask: next, text: detail.task.result || m.text }));
      if (next.status === before.status) return;
      if (next.status === "waiting_approval") latest.current.notify(t("agents.notify"), detail.task.prompt.slice(0, 120));
      if (next.status === "done") latest.current.notify("Resposta concluída", "", "success", null, "responses");
    },
    [patch]
  );

  // On load every unfinished task is read once (a server restart turns it into "interrupted"), then the live ones.
  useEffect(() => {
    let timer;
    let stopped = false;
    let first = true;
    async function tick() {
      const watched = first ? [...LIVE_STATUSES, "interrupted"] : LIVE_STATUSES;
      first = false;
      await Promise.all(
        agentMessages(latest.current.chats)
          .filter(({ message }) => watched.includes(message.agentTask.status))
          .map(refresh)
      );
      if (!stopped) timer = setTimeout(tick, POLL_MS);
    }
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [refresh]);

  return useCallback(
    async (messageId, type, decision) => {
      const found = agentMessages(latest.current.chats).find(({ message }) => message.id === messageId);
      if (!found) return;
      const task = found.message.agentTask;
      try {
        if (type === "decide") await decideTask(task.id, task.pending.id, task.pending.actions.map(() => decision));
        else await (type === "continue" ? continueTask : cancelTask)(task.id);
        // Marked as queued so the watch picks it up again even if it was not live.
        if (type !== "cancel") {
          patch(found.chatId, messageId, () => ({ agentTask: { ...task, status: "queued", pending: null, error: null } }));
        } else await refresh(found);
      } catch (error) {
        latest.current.notify(t(`agents.err.${["offline", "missing_key", "wrong_status"].includes(error.code) ? error.code : "generic"}`), "", "error");
        await refresh(found);
      }
    },
    [patch, refresh]
  );
}

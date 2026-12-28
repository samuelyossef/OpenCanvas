// Notifies when a background task starts waiting for approval, also with the Agents screen closed.
import { useEffect, useRef } from "react";
import { ACTIVE_STATUSES, listTasks } from "../services/agentTasks.js";
import { t } from "../i18n";

/** `screen` restarts the watch when the person opens or closes the Agents screen. */
export function useAgentNotices(notify, screen) {
  const seen = useRef(new Set());
  const notifyRef = useRef(notify);
  useEffect(() => {
    notifyRef.current = notify;
  }, [notify]);

  useEffect(() => {
    let timer;
    let stopped = false;
    async function check() {
      let tasks;
      try {
        tasks = await listTasks();
      } catch {
        return; // no local server here (for example, the published site)
      }
      if (stopped) return;
      for (const task of tasks) {
        const key = `${task.id}:${task.pending?.id}`;
        if (task.status !== "waiting_approval" || seen.current.has(key)) continue;
        seen.current.add(key);
        notifyRef.current(t("agents.notify"), task.prompt.slice(0, 120));
      }
      timer = setTimeout(check, tasks.some((task) => ACTIVE_STATUSES.includes(task.status)) ? 3000 : 15000);
    }
    check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [screen]);
}

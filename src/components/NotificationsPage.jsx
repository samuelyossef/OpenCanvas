import React, { useMemo, useState } from "react";
import { ArrowLeft, Bell, CheckCheck, Trash2 } from "lucide-react";

import { t, getLanguage } from "../i18n/index.js";
import { cn } from "../lib/utils";
import { ToastToneIcon } from "../lib/notifications";
import {
  NOTIFICATION_FILTERS,
  countUnread,
  dayKeyOf,
  filterNotifications,
  formatNotificationTime,
  groupNotificationsByDay,
  yesterdayKeyOf,
} from "../lib/notificationHistory.js";

const LOCALES = { en: "en-US", pt: "pt-BR", es: "es-ES" };

/** Full-screen history of the notification center: every notice it has seen, grouped by day. */
export function NotificationsPage({ notifications, onBack, onOpen, onRunAction, onMarkAllRead, onClear }) {
  const [filter, setFilter] = useState("all");
  const locale = LOCALES[getLanguage()] || "en-US";

  const visible = useMemo(() => filterNotifications(notifications, filter), [notifications, filter]);
  const groups = useMemo(() => groupNotificationsByDay(visible), [visible]);
  const unread = useMemo(() => countUnread(notifications), [notifications]);
  const todayKey = dayKeyOf(Date.now());
  const yesterdayKey = yesterdayKeyOf();

  const groupLabel = (group) => {
    if (group.key === todayKey) return t("notifPage.today");
    if (group.key === yesterdayKey) return t("notifPage.yesterday");
    return new Date(group.at).toLocaleDateString(locale, { day: "2-digit", month: "long", year: "numeric" });
  };

  const handleClear = () => {
    if (notifications.length === 0) return;
    if (window.confirm(t("notifPage.clearConfirm"))) onClear();
  };

  return (
    <div className="fixed inset-0 z-40 flex flex-col overflow-y-auto bg-white">
      <header className="sticky top-0 z-10 border-b border-neutral-100 bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              aria-label={t("notifPage.back")}
              title={t("notifPage.back")}
              className="grid size-8 cursor-pointer place-items-center rounded-full text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
            >
              <ArrowLeft className="size-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm font-semibold text-neutral-900">{t("notifPage.title")}</h1>
              <p className="text-[11px] text-neutral-500">
                {t("notifPage.count", { count: notifications.length })}
                {unread > 0 && ` · ${t("notifPage.unreadCount", { count: unread })}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onMarkAllRead}
              disabled={unread === 0}
              title={t("app.markAllRead")}
              aria-label={t("app.markAllRead")}
              className="grid size-8 cursor-pointer place-items-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 disabled:cursor-not-allowed disabled:text-neutral-300 disabled:hover:bg-transparent"
            >
              <CheckCheck className="size-4" />
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={notifications.length === 0}
              title={t("app.clearNotifs")}
              aria-label={t("app.clearNotifs")}
              className="grid size-8 cursor-pointer place-items-center rounded-full text-neutral-500 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:text-neutral-300 disabled:hover:bg-transparent"
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-3xl gap-1 overflow-x-auto px-4 pb-3 text-xs sm:px-6">
          {NOTIFICATION_FILTERS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
              className={cn(
                "cursor-pointer rounded-full px-3 py-1 font-medium whitespace-nowrap transition-colors",
                filter === id
                  ? "bg-neutral-900 text-white"
                  : "text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
              )}
            >
              {t(`notifPage.filter.${id}`)}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
        {notifications.length === 0 ? (
          <EmptyState title={t("notifPage.empty")} hint={t("notifPage.emptyHint")} />
        ) : groups.length === 0 ? (
          <EmptyState title={t("notifPage.emptyFilter")} />
        ) : (
          <div className="space-y-6">
            {groups.map((group) => (
              <section key={group.key}>
                <h2 className="mb-2 text-[11px] font-semibold tracking-wide text-neutral-400 uppercase">
                  {groupLabel(group)}
                </h2>
                <ul className="divide-y divide-neutral-100 overflow-hidden rounded-2xl border border-neutral-200/80">
                  {group.items.map((n) => (
                    <li key={n.id} className={cn(n.unread && "bg-neutral-50/80")}>
                      <button
                        type="button"
                        onClick={() => onOpen(n)}
                        className="flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-neutral-50"
                      >
                        <span className="mt-0.5">
                          <ToastToneIcon tone={n.type} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className={cn("truncate text-xs text-neutral-900", n.unread ? "font-semibold" : "font-medium")}>
                              {n.title}
                            </span>
                            <span className="flex shrink-0 items-center gap-2 text-[10.5px] text-neutral-400">
                              {formatNotificationTime(n.at, locale)}
                              {n.unread && <span aria-label="não lida" className="size-1.5 rounded-full bg-neutral-900" />}
                            </span>
                          </div>
                          {n.detail && (
                            <p className="mt-0.5 text-[11.5px] leading-relaxed break-words text-neutral-500">{n.detail}</p>
                          )}
                          {n.actionTarget && (
                            <span className="mt-1 inline-block text-[11px] font-medium text-neutral-700 underline underline-offset-2">
                              {t("notifPage.open")}
                            </span>
                          )}
                        </div>
                      </button>
                      {n.actions?.length > 0 && (
                        <div className="flex flex-wrap gap-2 px-4 pb-3 pl-11">
                          {n.actions.map((act) => (
                            <button
                              key={act.label}
                              type="button"
                              onClick={() => onRunAction(n, act)}
                              className="cursor-pointer rounded-full bg-neutral-900 px-3 py-1.5 text-[11px] font-medium text-white transition-opacity hover:opacity-90"
                            >
                              {act.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

function EmptyState({ title, hint }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="mb-3 grid size-10 place-items-center rounded-2xl bg-neutral-100 text-neutral-400">
        <Bell className="size-4" />
      </div>
      <p className="text-sm font-medium text-neutral-700">{title}</p>
      {hint && <p className="mt-1 max-w-sm text-xs text-neutral-400">{hint}</p>}
    </div>
  );
}

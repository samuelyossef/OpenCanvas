import React, { useState } from "react";
import { t } from "../i18n";
import { useLanguage } from "../i18n/useLanguage.js";
import { getComposioApiKey, setComposioApiKey } from "../config/apiKey";
import { authorizeComposioToolkit, listComposioToolkits } from "../services/composio";

const INPUT =
  "w-full rounded-md border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-neutral-400";

/** Settings card: the person's own Composio key and the apps connected through it. */
export function ComposioPanel() {
  useLanguage();
  const [key, setKey] = useState(getComposioApiKey());
  const [configured, setConfigured] = useState(Boolean(getComposioApiKey()));
  const [apps, setApps] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busySlug, setBusySlug] = useState("");
  const [status, setStatus] = useState({ tone: "", text: "" });

  const run = async (task) => {
    try {
      await task();
    } catch (error) {
      setStatus({ tone: "error", text: error?.message || t("composio.err.generic") });
    }
  };

  const save = (event) => {
    event.preventDefault();
    setComposioApiKey(key);
    const has = Boolean(key.trim());
    setConfigured(has);
    setApps(null);
    setStatus({ tone: "ok", text: has ? t("composio.saved") : t("composio.removed") });
  };

  const remove = () => {
    setKey("");
    setComposioApiKey("");
    setConfigured(false);
    setApps(null);
    setStatus({ tone: "ok", text: t("composio.removed") });
  };

  const load = () =>
    run(async () => {
      setLoading(true);
      setStatus({ tone: "", text: "" });
      try {
        setApps(await listComposioToolkits());
      } finally {
        setLoading(false);
      }
    });

  const connect = (app) =>
    run(async () => {
      setBusySlug(app.slug);
      try {
        const url = await authorizeComposioToolkit(app.slug);
        if (!url) throw new Error(t("composio.err.generic"));
        const opened = window.open(url, "_blank", "noopener,noreferrer");
        setStatus({
          tone: opened ? "ok" : "error",
          text: opened
            ? t("composio.opened", { app: app.name || app.slug })
            : t("composio.popupBlocked", { url }),
        });
      } finally {
        setBusySlug("");
      }
    });

  return (
    <div className="space-y-3 rounded-2xl border border-neutral-200/90 bg-white p-5">
      <div>
        <h3 className="text-sm font-semibold text-neutral-900">{t("composio.title")}</h3>
        <p className="mt-0.5 text-xs text-neutral-500">{t("composio.desc")}</p>
      </div>

      <form onSubmit={save} className="flex flex-col gap-2 sm:flex-row">
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder={t("composio.keyPlaceholder")}
          aria-label={t("composio.keyLabel")}
          className={`flex-1 ${INPUT}`}
        />
        <div className="flex gap-2">
          {configured && (
            <button
              type="button"
              onClick={remove}
              className="flex-1 rounded-md border border-neutral-200 px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-50"
            >
              {t("composio.remove")}
            </button>
          )}
          <button
            type="submit"
            className="flex-1 rounded-md bg-neutral-900 px-3 py-2 text-sm text-white hover:bg-neutral-800"
          >
            {t("composio.save")}
          </button>
        </div>
      </form>

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-neutral-600">{t("composio.apps")}</span>
        <button
          type="button"
          onClick={load}
          disabled={!configured || loading}
          className="rounded-md border border-neutral-200 px-3 py-1.5 text-xs text-neutral-800 hover:bg-neutral-50 disabled:opacity-50"
        >
          {loading ? t("composio.loading") : t("composio.load")}
        </button>
      </div>

      {!configured && <p className="text-xs text-neutral-500">{t("composio.noKey")}</p>}

      {apps && (
        <ul className="grid max-h-72 gap-1.5 overflow-y-auto sm:grid-cols-2">
          {apps.map((app) => (
            <li
              key={app.slug}
              className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 px-3 py-2"
            >
              <span className="truncate text-sm text-neutral-800">{app.name || app.slug}</span>
              {app.connected ? (
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                  {t("composio.connected")}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => connect(app)}
                  disabled={busySlug === app.slug}
                  className="rounded-md border border-neutral-200 px-2.5 py-1 text-xs text-neutral-800 hover:bg-neutral-50 disabled:opacity-50"
                >
                  {t("composio.connect")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {status.text && (
        <p
          role="status"
          className={`text-xs ${status.tone === "error" ? "text-red-700" : "text-emerald-700"}`}
        >
          {status.text}
        </p>
      )}
    </div>
  );
}

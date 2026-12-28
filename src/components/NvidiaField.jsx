import React, { useEffect, useState } from "react";
import { t } from "../i18n";
import { useLanguage } from "../i18n/useLanguage.js";
import { getNvidiaApiKey, getNvidiaModel, setNvidiaApiKey, setNvidiaModel } from "../config/apiKey";
import { fetchNvidiaModels } from "../services/nvidia.js";

const INPUT =
  "w-full rounded-md border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-neutral-400";
const BUTTON = "rounded-md border border-neutral-200 px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-50";

/**
 * NVIDIA key and model. The key is saved in this browser only. Every model the key can see is listed,
 * and the chosen one is used by chat and Canvas text while NVIDIA is the active provider.
 */
export function NvidiaField({ onSaved }) {
  useLanguage();
  const [key, setKey] = useState(getNvidiaApiKey());
  const [configured, setConfigured] = useState(Boolean(getNvidiaApiKey()));
  const [model, setModel] = useState(getNvidiaModel());
  const [models, setModels] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadModels = async (apiKey) => {
    if (!apiKey) {
      setModels([]);
      return;
    }
    setLoading(true);
    setError("");
    try {
      setModels(await fetchNvidiaModels(apiKey));
    } catch (err) {
      setModels([]);
      setError(t("nvidia.loadFailed", { message: err.message }));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadModels(getNvidiaApiKey());
    // Loads once when the tab opens; saving a new key reloads it below.
  }, []);

  const apply = async (nextKey) => {
    setNvidiaApiKey(nextKey);
    setConfigured(Boolean(nextKey));
    setMessage("");
    onSaved?.(Boolean(nextKey));
    await loadModels(nextKey);
  };

  const save = async (e) => {
    e.preventDefault();
    const clean = key.trim();
    if (!clean) {
      await apply("");
      setMessage(t("nvidia.removedNoKey"));
      return;
    }
    await apply(clean);
    setMessage(t("nvidia.saved"));
  };

  const clear = async () => {
    setKey("");
    await apply("");
    setMessage(t("key.removed"));
  };

  const choose = (id) => {
    setModel(id);
    setNvidiaModel(id);
    onSaved?.(true);
  };

  // Keep the saved model visible even when the list has not loaded yet.
  const options = models.some((m) => m.id === model) || !model ? models : [{ id: model, owner: "" }, ...models];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-neutral-900">
          {t("nvidia.title")} <span className="font-normal text-neutral-400">{t("key.optional")}</span>
        </h3>
        <span className={`text-xs ${configured ? "text-emerald-700" : "text-neutral-400"}`}>
          {configured ? t("nvidia.statusSaved") : t("nvidia.statusNotSaved")}
        </span>
      </div>
      <p className="mt-1 text-xs text-neutral-500">{t("nvidia.help")}</p>

      <form onSubmit={save} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          aria-label={t("nvidia.keyLabel")}
          placeholder={t("nvidia.placeholder")}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          className={`flex-1 ${INPUT}`}
        />
        <div className="flex gap-2">
          {configured && (
            <button type="button" onClick={clear} className={`flex-1 ${BUTTON}`}>
              {t("key.remove")}
            </button>
          )}
          <button type="submit" className="flex-1 rounded-md bg-neutral-900 px-3 py-2 text-sm text-white hover:bg-neutral-800">
            {t("key.save")}
          </button>
        </div>
      </form>

      <label className="mt-4 block">
        <span className="text-xs font-medium text-neutral-700">{t("nvidia.modelLabel")}</span>
        <select
          className={`mt-1 ${INPUT}`}
          value={model}
          disabled={!configured || loading || options.length === 0}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">{loading ? t("nvidia.loadingModels") : t("nvidia.chooseModel")}</option>
          {options.map((m) => (
            <option key={m.id} value={m.id}>
              {m.id}
            </option>
          ))}
        </select>
      </label>
      {models.length > 0 && <p className="mt-1 text-[11px] text-neutral-500">{t("nvidia.modelCount", { count: models.length })}</p>}
      <p className="mt-2 text-[11px] text-neutral-500">{t("nvidia.limits")}</p>

      {message && (
        <p role="status" className="mt-2 text-xs text-emerald-700">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

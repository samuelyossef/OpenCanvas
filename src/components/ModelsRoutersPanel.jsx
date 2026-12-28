import { t } from "../i18n";
import { useLanguage } from "../i18n/useLanguage.js";
import React, { useState } from "react";
import { Layers } from "lucide-react";
import { ApiKeyField, OpenRouterField } from "./ApiKeyField";
import { NvidiaField } from "./NvidiaField";
import { OpenRouterRoutingPanel } from "./OpenRouterRoutingPanel";
import { CHAT_MODELS, NANO_BANANA_MODELS } from "../config/constants";
import {
  getActiveProvider,
  getDefaultChatModel,
  getDefaultImageModel,
  isDecisionsEnabled,
  setActiveProvider,
  setDefaultChatModel,
  setDefaultImageModel,
  setDecisionsEnabled,
} from "../config/modelPrefs";
import { getOcrEnabled, setOcrEnabled } from "../config/ocrPrefs";

const SELECT_CLASS =
  "w-full rounded-md border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-neutral-400";
const CARD = "rounded-2xl border border-neutral-200/90 bg-white p-5";
const PROVIDER_TABS = [
  { id: "gemini", label: "Gemini" },
  { id: "openrouter", label: "OpenRouter" },
  { id: "nvidia", label: "NVIDIA" },
];

/**
 * Settings page with models and routing, in two tabs: Gemini and OpenRouter.
 * Each tab has its own key and options. Fields are editable and save immediately.
 */
export function ModelsRoutersPanel({ initialProvider = "gemini" }) {
  useLanguage();
  const [provider, setProvider] = useState(initialProvider);
  // Only one provider is active: it is the one that chat, Canvas and the other functions use.
  const [activeProvider, setActiveProviderState] = useState(getActiveProvider());
  const chooseActive = (id) => {
    setActiveProvider(id);
    setActiveProviderState(id);
  };
  const [chatModel, setChatModel] = useState(getDefaultChatModel());
  const [imageModel, setImageModel] = useState(getDefaultImageModel());
  const [decisions, setDecisions] = useState(isDecisionsEnabled());
  const [ocr, setOcr] = useState(getOcrEnabled);
  // Keys live in localStorage; this counter tells the OpenRouter catalog to reload on save.
  const [keyVersion, setKeyVersion] = useState(0);
  const refreshKeys = () => setKeyVersion((version) => version + 1);

  // "Auto" already exists in the catalog; rewriting the name avoids a duplicate option.
  const chatOptions = CHAT_MODELS.map((m) =>
    m.id === "Auto" ? { ...m, name: "Auto · escolhe a cada pedido" } : m
  );
  const activeChat = chatOptions.find((m) => m.id === chatModel);

  return (
    <div className="space-y-6">
      <div>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 text-[11px] font-medium text-neutral-700">
          <Layers className="size-3" />
          <span>{t("models.geminiOpenrouter")}</span>
        </div>
        <h2 className="mt-2 text-xl font-semibold tracking-tight text-neutral-900">
          {t("models.heading")}
        </h2>
        <p className="mt-1 max-w-2xl text-xs leading-relaxed text-neutral-500">
          {t("models.subtitle")}
        </p>
      </div>

      <section className={CARD}>
        <h3 className="text-sm font-semibold text-neutral-900">{t("models.activeProvider")}</h3>
        <p className="mt-1 text-xs text-neutral-500">
          {t("models.providerHint")}
        </p>
        <div role="radiogroup" aria-label="Provedor ativo" className="mt-3 inline-flex gap-1 rounded-lg bg-neutral-100 p-1">
          {PROVIDER_TABS.map((tab) => {
            const on = activeProvider === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => chooseActive(tab.id)}
                className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  on ? "bg-neutral-900 text-white" : "text-neutral-500 hover:text-neutral-800"
                }`}
              >
                <span className={`size-2 rounded-full ${on ? "bg-emerald-400" : "bg-neutral-300"}`} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </section>

      <div role="tablist" aria-label="Provedor" className="inline-flex gap-1 rounded-lg bg-neutral-100 p-1">
        {PROVIDER_TABS.map((tab) => {
          const selected = provider === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`provider-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`provider-panel-${tab.id}`}
              onClick={() => setProvider(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                selected ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500 hover:text-neutral-800"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {provider === "gemini" ? (
        <div role="tabpanel" id="provider-panel-gemini" aria-labelledby="provider-tab-gemini" className="space-y-6">
          <section className={CARD}>
            <h3 className="text-sm font-semibold text-neutral-900">{t("models.defaultText")}</h3>
            <p className="mt-1 text-xs text-neutral-500">{t("models.defaultTextHint")}</p>
            <label className="mt-3 block">
              <span className="sr-only">{t("models.defaultText")}</span>
              <select
                className={SELECT_CLASS}
                value={chatModel}
                onChange={(e) => {
                  setChatModel(e.target.value);
                  setDefaultChatModel(e.target.value);
                }}
              >
                {chatOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            {activeChat?.note && <p className="mt-2 text-[11px] text-neutral-500">{activeChat.note}</p>}
          </section>

          <section className={CARD}>
            <ApiKeyField onSaved={refreshKeys} />
          </section>

          <section className={CARD}>
            <h3 className="text-sm font-semibold text-neutral-900">{t("models.defaultImage")}</h3>
            <p className="mt-1 text-xs text-neutral-500">{t("models.defaultImageHint")}</p>
            <label className="mt-3 block">
              <span className="sr-only">{t("models.defaultImage")}</span>
              <select
                className={SELECT_CLASS}
                value={imageModel}
                onChange={(e) => {
                  setImageModel(e.target.value);
                  setDefaultImageModel(e.target.value);
                }}
              >
                {NANO_BANANA_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} · {m.note}
                  </option>
                ))}
              </select>
            </label>
          </section>
        </div>
      ) : provider === "nvidia" ? (
        <div role="tabpanel" id="provider-panel-nvidia" aria-labelledby="provider-tab-nvidia" className="space-y-6">
          <section className={CARD}>
            <NvidiaField onSaved={refreshKeys} />
          </section>
        </div>
      ) : (
        <div role="tabpanel" id="provider-panel-openrouter" aria-labelledby="provider-tab-openrouter" className="space-y-6">
          <section className={CARD}>
            <OpenRouterField onSaved={refreshKeys} />
          </section>

          <section className={CARD}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">{t("models.decisions")}</h3>
                <p className="mt-1 max-w-xl text-xs leading-relaxed text-neutral-500">
                  {t("models.decisionsHelp")}
                  (gemini-decision-1). Conversas simples nunca a usam. Desligada, o roteamento é sempre por
                  regras locais.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={decisions}
                aria-label="Usar Decisions API"
                onClick={() => {
                  setDecisions(!decisions);
                  setDecisionsEnabled(!decisions);
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                  decisions ? "bg-neutral-900" : "bg-neutral-300"
                }`}
              >
                <span
                  className={`inline-block size-4 transform rounded-full bg-white transition-transform ${
                    decisions ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          </section>

          <section className={CARD}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">{t("ocr.title")}</h3>
                <p className="mt-1 max-w-xl text-xs leading-relaxed text-neutral-500">{t("ocr.help")}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={ocr}
                aria-label={t("ocr.toggleLabel")}
                onClick={() => {
                  setOcr(!ocr);
                  setOcrEnabled(!ocr);
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                  ocr ? "bg-neutral-900" : "bg-neutral-300"
                }`}
              >
                <span
                  className={`inline-block size-4 transform rounded-full bg-white transition-transform ${
                    ocr ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          </section>

          <section className={CARD}>
            <h3 className="text-sm font-semibold text-neutral-900">{t("models.openrouterByFunction")}</h3>
            <p className="mt-1 text-xs text-neutral-500">
              {t("models.fallbacksHelp")}
              escolhido.
            </p>
            <OpenRouterRoutingPanel refreshToken={keyVersion} />
          </section>

          <p className="text-[11px] text-neutral-400">
            O catálogo do OpenRouter é carregado ao abrir esta aba, fica em cache nesta sessão e é atualizado ao
            salvar uma chave.
          </p>
        </div>
      )}
    </div>
  );
}

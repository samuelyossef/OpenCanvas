import React, { useState } from "react";
import { Layers } from "lucide-react";
import { ApiKeyField, OpenRouterField } from "./ApiKeyField";
import { OpenRouterRoutingPanel } from "./OpenRouterRoutingPanel";
import { CHAT_MODELS, NANO_BANANA_MODELS } from "../config/constants";
import { getGeminiApiKey, getOpenRouterApiKey } from "../config/apiKey";
import {
  getDefaultChatModel,
  getDefaultImageModel,
  isDecisionsEnabled,
  setDefaultChatModel,
  setDefaultImageModel,
  setDecisionsEnabled,
} from "../config/modelPrefs";

const SELECT_CLASS =
  "w-full rounded-md border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-neutral-400";
const CARD = "rounded-2xl border border-neutral-200/90 bg-white p-5";

const PROVIDERS = [
  { id: "gemini", label: "Gemini" },
  { id: "openrouter", label: "OpenRouter" },
];

/** Página de Configurações só com modelos e roteamento. Os campos são editáveis e salvam na hora. */
export function ModelsRoutersPanel() {
  const [chatModel, setChatModel] = useState(getDefaultChatModel());
  const [imageModel, setImageModel] = useState(getDefaultImageModel());
  const [decisions, setDecisions] = useState(isDecisionsEnabled());
  // Quem só tem chave do OpenRouter cai direto na aba certa.
  const [provider, setProvider] = useState(() =>
    !getGeminiApiKey() && getOpenRouterApiKey() ? "openrouter" : "gemini"
  );
  // As chaves vivem no localStorage; este contador atualiza os pontos das abas ao salvar.
  const [, setKeyVersion] = useState(0);
  const refreshKeys = () => setKeyVersion((version) => version + 1);

  const geminiReady = Boolean(getGeminiApiKey());
  const openRouterReady = Boolean(getOpenRouterApiKey());

  // "Auto" já existe no catálogo; reescrever o nome evita uma opção duplicada.
  const chatOptions = CHAT_MODELS.map((m) =>
    m.id === "Auto" ? { ...m, name: "Auto · escolhe a cada pedido" } : m
  );
  const activeChat = chatOptions.find((m) => m.id === chatModel);

  const isReady = (id) => (id === "gemini" ? geminiReady : openRouterReady);

  return (
    <div className="space-y-6">
      <div>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 text-[11px] font-medium text-neutral-700">
          <Layers className="size-3" />
          <span>Gemini · OpenRouter</span>
        </div>
        <h2 className="mt-2 text-xl font-semibold tracking-tight text-neutral-900">
          Modelos e roteadores
        </h2>
        <p className="mt-1 max-w-2xl text-xs leading-relaxed text-neutral-500">
          Escolha o provedor e ajuste só o que ele usa. Tudo salva na hora neste navegador.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div
            role="tablist"
            aria-label="Provedor"
            className="inline-flex rounded-xl border border-neutral-200 bg-neutral-50 p-1"
          >
            {PROVIDERS.map((p) => {
              const active = provider === p.id;
              const ready = isReady(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  id={`provider-tab-${p.id}`}
                  aria-selected={active}
                  aria-controls={`provider-panel-${p.id}`}
                  onClick={() => setProvider(p.id)}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm transition-colors ${
                    active
                      ? "bg-white font-medium text-neutral-900 shadow-sm"
                      : "text-neutral-500 hover:text-neutral-800"
                  }`}
                >
                  {p.label}
                  <span
                    className={`size-1.5 rounded-full ${
                      ready ? "bg-emerald-500" : "bg-neutral-300"
                    }`}
                    aria-hidden="true"
                  />
                  <span className="sr-only">{ready ? "chave configurada" : "sem chave"}</span>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-neutral-500">
            {provider === "gemini"
              ? "Provedor padrão: modelo de texto, imagem e Decisions."
              : "Opcional: chave própria, modelos por função e fallbacks."}
          </p>
        </div>
      </div>

      <div
        id="provider-panel-gemini"
        role="tabpanel"
        aria-labelledby="provider-tab-gemini"
        hidden={provider !== "gemini"}
        className="space-y-6"
      >
        <section className={CARD}>
          <ApiKeyField onSaved={refreshKeys} />
        </section>

        <section className={CARD}>
          <h3 className="text-sm font-semibold text-neutral-900">Modelo de texto padrão</h3>
          <p className="mt-1 text-xs text-neutral-500">
            Usado pelo Gemini ao abrir uma nova conversa.
          </p>
          <label className="mt-3 block">
            <span className="sr-only">Modelo de texto padrão</span>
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
          {activeChat?.note && (
            <p className="mt-2 text-[11px] text-neutral-500">{activeChat.note}</p>
          )}
        </section>

        <section className={CARD}>
          <h3 className="text-sm font-semibold text-neutral-900">Modelo de imagem padrão</h3>
          <p className="mt-1 text-xs text-neutral-500">
            Usado para gerar e editar imagens (família Nano Banana).
          </p>
          <label className="mt-3 block">
            <span className="sr-only">Modelo de imagem padrão</span>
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

        <section className={CARD}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">Decisions API (roteamento)</h3>
              <p className="mt-1 max-w-xl text-xs leading-relaxed text-neutral-500">
                Usa a Decisions API para decidir formato, pesquisa e Canvas. Com um modelo escolhido
                na aba Decisions do OpenRouter, a chamada vai para lá; sem modelo, continua no
                Gemini (gemini-decision-1). Conversas simples nunca a usam. Desligada, o roteamento
                é sempre por regras locais.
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
      </div>

      <div
        id="provider-panel-openrouter"
        role="tabpanel"
        aria-labelledby="provider-tab-openrouter"
        hidden={provider !== "openrouter"}
        className="space-y-6"
      >
        <section className={CARD}>
          <OpenRouterField onSaved={refreshKeys} />
        </section>

        <section className={CARD}>
          <h3 className="text-sm font-semibold text-neutral-900">OpenRouter por função</h3>
          <p className="mt-1 text-xs text-neutral-500">
            Um modelo principal e fallbacks para cada função, usados quando há chave do OpenRouter e
            um modelo escolhido. Sem chave ou sem modelo, a função continua no Gemini. As abas
            mostram um ponto verde quando a função já tem modelo escolhido.
          </p>
          <OpenRouterRoutingPanel />
        </section>

        <p className="text-[11px] text-neutral-400">
          O catálogo do OpenRouter é carregado ao abrir esta página e fica em cache nesta sessão.
        </p>
      </div>
    </div>
  );
}

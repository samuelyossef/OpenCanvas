import React, { useState } from "react";
import { Layers } from "lucide-react";
import { ApiKeyField, OpenRouterField } from "./ApiKeyField";
import { OpenRouterRoutingPanel } from "./OpenRouterRoutingPanel";
import { CHAT_MODELS, NANO_BANANA_MODELS } from "../config/constants";
import { getGeminiApiKey } from "../config/apiKey";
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

/** Página de Configurações só com modelos e roteamento. Os campos são editáveis e salvam na hora. */
export function ModelsRoutersPanel() {
  const [chatModel, setChatModel] = useState(getDefaultChatModel());
  const [imageModel, setImageModel] = useState(getDefaultImageModel());
  const [decisions, setDecisions] = useState(isDecisionsEnabled());
  // As chaves vivem no localStorage; este contador avisa o catálogo do OpenRouter ao salvar.
  const [keyVersion, setKeyVersion] = useState(0);
  const refreshKeys = () => setKeyVersion((version) => version + 1);

  // "Auto" já existe no catálogo; reescrever o nome evita uma opção duplicada.
  const chatOptions = CHAT_MODELS.map((m) =>
    m.id === "Auto" ? { ...m, name: "Auto · escolhe a cada pedido" } : m
  );
  const activeChat = chatOptions.find((m) => m.id === chatModel);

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
          Chaves, modelo de cada função e roteamento do OpenRouter. Tudo salva na hora neste navegador.
        </p>
      </div>

      <div className="space-y-6">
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

        {/* Chaves logo abaixo do modelo de texto: Gemini primeiro, depois OpenRouter (opcional). */}
        <section className={CARD}>
          <ApiKeyField onSaved={refreshKeys} />
        </section>

        <section className={CARD}>
          <OpenRouterField onSaved={refreshKeys} />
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

      <section className={CARD}>
        <h3 className="text-sm font-semibold text-neutral-900">OpenRouter por função</h3>
        <p className="mt-1 text-xs text-neutral-500">
          Um modelo principal e até três fallbacks para cada função, usados quando há chave do
          OpenRouter. Sem chave, tudo segue no Gemini. As abas mostram um ponto verde quando a
          função já tem modelo escolhido.
        </p>
        <OpenRouterRoutingPanel refreshToken={keyVersion} />
      </section>

      <p className="text-[11px] text-neutral-400">
        O catálogo do OpenRouter é carregado ao abrir esta página, fica em cache nesta sessão e é
        atualizado ao salvar uma chave.
      </p>
    </div>
  );
}

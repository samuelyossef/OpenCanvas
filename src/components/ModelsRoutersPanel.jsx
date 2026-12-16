import React, { useState } from "react";
import { Layers } from "lucide-react";
import { ApiKeyField, OpenRouterField } from "./ApiKeyField";
import { OpenRouterRoutingPanel } from "./OpenRouterRoutingPanel";
import { CHAT_MODELS, NANO_BANANA_MODELS } from "../config/constants";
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

/** Página de Configurações só com modelos e roteamento. Os campos são editáveis e salvam na hora. */
export function ModelsRoutersPanel() {
  const [chatModel, setChatModel] = useState(getDefaultChatModel());
  const [imageModel, setImageModel] = useState(getDefaultImageModel());
  const [decisions, setDecisions] = useState(isDecisionsEnabled());

  const chatOptions = [{ id: "Auto", name: "Auto (escolhe por pedido)", note: "" }, ...CHAT_MODELS];

  return (
    <>
      <div className="border-b border-neutral-100 pb-5">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 text-[11px] font-medium text-neutral-700">
          <Layers className="size-3" />
          <span>Modelos e roteadores</span>
        </div>
        <h2 className="mt-2 text-xl font-semibold tracking-tight text-neutral-900">Modelo de texto padrão</h2>
        <p className="mt-1 max-w-2xl text-xs leading-relaxed text-neutral-500">
          Escolha o modelo que o app usa ao abrir uma nova conversa. Em Auto, o app escolhe a cada pedido.
        </p>
        <select
          className={`${SELECT_CLASS} mt-3`}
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
      </div>

      <div className="border-b border-neutral-100 pb-5 pt-2">
        <ApiKeyField />
        <OpenRouterField />
        <OpenRouterRoutingPanel />
      </div>

      <div className="border-b border-neutral-100 pb-5 pt-2">
        <h2 className="text-xl font-semibold tracking-tight text-neutral-900">Modelo de imagem padrão</h2>
        <p className="mt-1 max-w-2xl text-xs leading-relaxed text-neutral-500">
          Usado para gerar e editar imagens (família Nano Banana).
        </p>
        <select
          className={`${SELECT_CLASS} mt-3`}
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
      </div>

      <div className="border-b border-neutral-100 pb-5 pt-2">
        <h2 className="text-xl font-semibold tracking-tight text-neutral-900">Decisions API (roteamento)</h2>
        <label className="mt-2 flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            className="mt-0.5 size-4"
            checked={decisions}
            onChange={(e) => {
              setDecisions(e.target.checked);
              setDecisionsEnabled(e.target.checked);
            }}
          />
          <span className="text-xs leading-relaxed text-neutral-600">
            Usar a Decisions API (gemini-decision-1) para tarefas. Ela decide formato, pesquisa e canvas. Conversas
            simples nunca a usam. Desmarque para sempre rotear por regras locais.
          </span>
        </label>
      </div>

      <p className="text-[11px] text-neutral-400">
        Modelos disponíveis: {CHAT_MODELS.map((m) => m.name).join(", ")}.
      </p>
    </>
  );
}

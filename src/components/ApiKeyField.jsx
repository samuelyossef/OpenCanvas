import React, { useState } from "react";
import {
  getGeminiApiKey,
  setGeminiApiKey,
  getOpenRouterApiKey,
  setOpenRouterApiKey,
} from "../config/apiKey";

const MODELS_URL = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1";

/**
 * Tests the key with a lightweight call (listing models).
 * Returns { status: "valid" | "invalid" | "network" | "error", message }.
 * The key is sent only in the header and is never logged to the console or shown on screen.
 */
async function validateGeminiApiKey(key) {
  if (!key) return { status: "invalid", message: "Cole uma chave antes de validar." };
  try {
    const res = await fetch(MODELS_URL, { headers: { "x-goog-api-key": key } });
    if (res.ok) return { status: "valid", message: "Chave válida. Pode usar o app." };
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      return { status: "invalid", message: "Chave inválida ou sem permissão para a API Gemini." };
    }
    if (res.status === 429) {
      return { status: "error", message: "Limite de uso atingido. A chave existe, tente mais tarde." };
    }
    return { status: "error", message: `A API respondeu com erro (HTTP ${res.status}).` };
  } catch {
    return { status: "network", message: "Não foi possível conectar à API. Verifique sua internet." };
  }
}

const TONE = {
  valid: "text-emerald-700",
  invalid: "text-red-700",
  network: "text-amber-700",
  error: "text-amber-700",
};

const INPUT =
  "w-full rounded-md border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-neutral-400";

function KeyStatus({ configured }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
        configured ? "bg-emerald-50 text-emerald-700" : "bg-neutral-100 text-neutral-500"
      }`}
    >
      <span
        className={`size-1.5 rounded-full ${configured ? "bg-emerald-500" : "bg-neutral-400"}`}
      />
      {configured ? "Configurada" : "Sem chave"}
    </span>
  );
}

export function ApiKeyField({ onSaved }) {
  const [value, setValue] = useState(getGeminiApiKey());
  const [saved, setSaved] = useState(Boolean(getGeminiApiKey()));
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);

  const save = () => {
    setGeminiApiKey(value);
    setSaved(Boolean(value.trim()));
    setResult(null);
    onSaved?.(Boolean(value.trim()));
  };

  const validate = async () => {
    setChecking(true);
    setResult(null);
    const r = await validateGeminiApiKey(value.trim());
    setResult(r);
    setChecking(false);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-neutral-900">Gemini</h3>
        <KeyStatus configured={saved} />
      </div>
      <p className="mt-1 text-xs text-neutral-500">
        Sua chave fica salva só neste navegador. Obtenha uma em aistudio.google.com/apikey.
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setResult(null);
          }}
          placeholder="Cole sua chave aqui"
          aria-label="Chave da API Gemini"
          className={`flex-1 ${INPUT}`}
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={validate}
            disabled={checking || !value.trim()}
            className="flex-1 rounded-md border border-neutral-200 px-3 py-2 text-sm text-neutral-800 hover:bg-neutral-50 disabled:opacity-50"
          >
            {checking ? "Validando…" : "Validar"}
          </button>
          <button
            type="button"
            onClick={save}
            className="flex-1 rounded-md bg-neutral-900 px-3 py-2 text-sm text-white hover:bg-neutral-800"
          >
            Salvar
          </button>
        </div>
      </div>
      {result && (
        <p role="status" className={`mt-2 text-xs ${TONE[result.status]}`}>
          {result.message}
        </p>
      )}
      {!saved && !result && (
        <p className="mt-2 text-xs text-amber-700">
          Sem chave do Gemini, os modelos Gemini não funcionam. Use o OpenRouter, logo abaixo,
          como alternativa.
        </p>
      )}
    </div>
  );
}

export function OpenRouterField({ onSaved }) {
  const [key, setKey] = useState(getOpenRouterApiKey());
  const [configured, setConfigured] = useState(Boolean(getOpenRouterApiKey()));
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [status, setStatus] = useState("");

  const apply = (nextKey, message) => {
    setOpenRouterApiKey(nextKey);
    setConfigured(Boolean(nextKey.trim()));
    setConfirmingRemove(false);
    setStatus(message);
    onSaved?.(Boolean(nextKey.trim()));
  };

  const save = (e) => {
    e.preventDefault();
    apply(
      key,
      key.trim()
        ? "Salvo. Escolha os modelos de cada função abaixo."
        : "Sem chave do OpenRouter. O chat e o Canvas usam o Gemini."
    );
  };

  const clear = () => {
    setKey("");
    apply("", "Chave removida. O app volta a usar o Gemini.");
  };

  return (
    <form onSubmit={save}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-neutral-900">
          OpenRouter <span className="font-normal text-neutral-400">(opcional)</span>
        </h3>
        <KeyStatus configured={configured} />
      </div>
      <p className="mt-1 text-xs text-neutral-500">
        Com uma chave salva, chat, Canvas, imagem e voz podem usar o OpenRouter. Defina um limite
        de crédito em openrouter.ai/keys.
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          aria-label="Chave da API OpenRouter"
          placeholder="Chave do OpenRouter"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          className={`flex-1 ${INPUT}`}
        />
        <div className="flex gap-2">
          {confirmingRemove ? (
            <>
              <button
                type="button"
                onClick={() => setConfirmingRemove(false)}
                className="flex-1 rounded-md border border-neutral-200 px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={clear}
                className="flex-1 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 hover:bg-red-100"
              >
                Confirmar remoção
              </button>
            </>
          ) : (
            <>
              {configured && (
                <button
                  type="button"
                  onClick={() => setConfirmingRemove(true)}
                  className="flex-1 rounded-md border border-neutral-200 px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-50"
                >
                  Remover
                </button>
              )}
              <button
                type="submit"
                className="flex-1 rounded-md bg-neutral-900 px-3 py-2 text-sm text-white hover:bg-neutral-800"
              >
                Salvar
              </button>
            </>
          )}
        </div>
      </div>
      {confirmingRemove && (
        <p className="mt-2 text-[11px] text-neutral-500">
          Confirmar apaga a chave só deste navegador e o app volta a usar o Gemini.{" "}
          <button
            type="button"
            onClick={() => setConfirmingRemove(false)}
            className="underline underline-offset-2 hover:text-neutral-800"
          >
            Cancelar
          </button>
        </p>
      )}
      {status && (
        <p role="status" className="mt-2 text-xs text-emerald-700">
          {status}
        </p>
      )}
    </form>
  );
}

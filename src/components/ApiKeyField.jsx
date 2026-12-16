import React, { useState } from "react";
import {
  getGeminiApiKey,
  setGeminiApiKey,
  getOpenRouterApiKey,
  setOpenRouterApiKey,
  getOpenRouterModel,
  setOpenRouterModel,
} from "../config/apiKey";

const MODELS_URL = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1";

/**
 * Testa a chave com uma chamada leve (listar modelos).
 * Retorna { status: "valid" | "invalid" | "network" | "error", message }.
 * A chave vai só no header e nunca é registrada no console ou na tela.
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

export function ApiKeyField() {
  const [value, setValue] = useState(getGeminiApiKey());
  const [saved, setSaved] = useState(Boolean(getGeminiApiKey()));
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);

  const save = () => {
    setGeminiApiKey(value);
    setSaved(Boolean(value.trim()));
    setResult(null);
  };

  const validate = async () => {
    setChecking(true);
    setResult(null);
    const r = await validateGeminiApiKey(value.trim());
    setResult(r);
    setChecking(false);
  };

  return (
    <div className="mx-auto mt-8 w-full max-w-2xl px-6">
      <h3 className="text-sm font-medium text-neutral-900">Chave da API Gemini</h3>
      <p className="mt-1 text-xs text-neutral-500">
        Sua chave fica salva só neste navegador. Obtenha uma em aistudio.google.com/apikey.
      </p>
      <div className="mt-3 flex gap-2">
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
          className="flex-1 rounded-md border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-neutral-400"
        />
        <button
          type="button"
          onClick={validate}
          disabled={checking || !value.trim()}
          className="rounded-md border border-neutral-300 px-4 py-2 text-sm text-neutral-800 disabled:opacity-50"
        >
          {checking ? "Validando…" : "Validar"}
        </button>
        <button
          type="button"
          onClick={save}
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm text-white"
        >
          Salvar
        </button>
      </div>
      {result && (
        <p role="status" className={`mt-2 text-xs ${TONE[result.status]}`}>
          {result.message}
        </p>
      )}
      {!saved && !result && !getOpenRouterApiKey() && (
        <p className="mt-2 text-xs text-amber-700">
          Sem chave, as respostas não funcionam. Cadastre a sua para começar.
        </p>
      )}
    </div>
  );
}

export function OpenRouterField() {
  const [key, setKey] = useState(getOpenRouterApiKey());
  const [status, setStatus] = useState("");

  const save = (e) => {
    e.preventDefault();
    setOpenRouterApiKey(key);
    setStatus(
      key.trim()
        ? "Salvo. Escolha os modelos de cada função abaixo."
        : "Sem chave do OpenRouter. O chat e o Canvas usam o Gemini."
    );
  };

  const input = "rounded-md border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-neutral-400";

  return (
    <form onSubmit={save} className="mx-auto mt-6 w-full max-w-2xl px-6">
      <h3 className="text-sm font-medium text-neutral-900">OpenRouter (opcional)</h3>
      <p className="mt-1 text-xs text-neutral-500">
        Com uma chave salva, chat, Canvas, imagem e voz podem usar o OpenRouter. Defina um limite de crédito em openrouter.ai/keys.
        Para voltar, apague a chave e salve.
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
          className={`flex-1 ${input}`}
        />
        <button type="submit" className="rounded-md bg-neutral-900 px-4 py-2 text-sm text-white">
          Salvar
        </button>
      </div>
      {status && (
        <p role="status" className="mt-2 text-xs text-emerald-700">
          {status}
        </p>
      )}
    </form>
  );
}

import { t } from "../i18n";
import { useLanguage } from "../i18n/useLanguage.js";
import React, { useState } from "react";
import { cn } from "../lib/utils";
import {
  USER_INSTRUCTIONS_MAX_LENGTH,
  getUserInstructions,
  isUserInstructionsEnabled,
  setUserInstructions,
  setUserInstructionsEnabled,
} from "../config/userInstructions";

export function UserInstructionsPanel() {
  useLanguage();
  const [text, setText] = useState(() => getUserInstructions());
  const [saved, setSaved] = useState(true);
  const [enabled, setEnabled] = useState(() => isUserInstructionsEnabled());

  const remaining = USER_INSTRUCTIONS_MAX_LENGTH - text.length;

  const handleChange = (event) => {
    setText(event.target.value.slice(0, USER_INSTRUCTIONS_MAX_LENGTH));
    setSaved(false);
  };

  const handleSave = () => {
    setUserInstructions(text);
    setSaved(true);
  };

  const handleToggle = () => {
    const next = !enabled;
    setEnabled(next);
    setUserInstructionsEnabled(next);
  };

  return (
    <div className="space-y-4">
      <div className="border-b border-neutral-100 pb-4">
        <h2 className="text-xl font-semibold tracking-tight text-neutral-900">{t("instructions.title")}</h2>
        <p className="mt-1 text-xs text-neutral-500">
          Regras permanentes que o modelo segue em todas as conversas, no chat e no Canvas. Ex.: “Sempre me chame de Sam no início de cada resposta”.
          Ficam só neste navegador e são enviadas apenas ao provedor escolhido.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-neutral-200/90 bg-neutral-50/50 p-4">
        <div>
          <div className="text-sm font-medium text-neutral-900">{t("instructions.useInReplies")}</div>
          <p className="mt-0.5 text-xs text-neutral-500">
            {enabled ? "Ligado: as instruções abaixo entram em cada chamada." : "Desligado: as instruções ficam salvas, mas não são enviadas."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={handleToggle}
          className={cn(
            "cursor-pointer rounded-full px-4 py-1.5 text-xs font-medium transition-colors",
            enabled ? "bg-neutral-900 text-white hover:opacity-90" : "bg-neutral-200 text-neutral-700 hover:bg-neutral-300"
          )}
        >
          {enabled ? "Ligado" : "Desligado"}
        </button>
      </div>

      <div className="space-y-2 rounded-2xl border border-neutral-200/90 p-4">
        <label htmlFor="user-instructions" className="text-sm font-medium text-neutral-900">
          Suas instruções
        </label>
        <textarea
          id="user-instructions"
          value={text}
          onChange={handleChange}
          rows={6}
          placeholder="Ex.: Sempre me chame de Sam no início de cada resposta. Prefira respostas curtas com listas."
          className="w-full resize-y rounded-xl border border-neutral-200 bg-white p-3 text-sm text-neutral-900 outline-none focus:border-neutral-400"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className={cn("text-xs", remaining < 200 ? "text-amber-700" : "text-neutral-500")}>
            {text.length}/{USER_INSTRUCTIONS_MAX_LENGTH} caracteres
          </span>
          <div className="flex items-center gap-3">
            {saved ? <span className="text-xs text-neutral-500">{t("instructions.savedHere")}</span> : null}
            <button
              type="button"
              onClick={handleSave}
              disabled={saved}
              className="cursor-pointer rounded-full bg-neutral-900 px-4 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-40"
            >
              Salvar instruções
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}


import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUp, Check, ChevronUp, Globe, Image as ImageIcon, Link2, Mic, Plus, RotateCcw, Square, Telescope, X } from "lucide-react";

import { VoiceBars } from "./ui";
import { CHAT_MODELS, DICTATION, NANO_BANANA_MODELS, PROMPTS, SPRING } from "../config/constants";
import { cn, extractUrlsFromText, formatFileSize, getFileDescriptor } from "../lib/utils";
import { ACCEPT_ATTRIBUTE, getAttachmentProblem } from "../lib/fileFormats";
import { extractFileText } from "../lib/fileExtraction";
import { prefetchOcr } from "../services/ocr/ocrAttachments.js";
import { getOcrEnabled } from "../config/ocrPrefs";
import { toastStore } from "../lib/notifications";
import { getNvidiaApiKey, getNvidiaModel, getOpenRouterApiKey, setNvidiaModel } from "../config/apiKey";
import { getFunctionPrefs } from "../config/openrouterPrefs";
import { t } from "../i18n";
import { useLanguage } from "../i18n/useLanguage.js";
import { composerDefaults } from "../config/composerDefaults";
import {
  getActiveProvider,
  getDefaultChatModel,
  getDefaultImageModel,
  setActiveProvider,
  setDefaultChatModel,
  setDefaultImageModel,
  subscribeModelPrefs,
} from "../config/modelPrefs";

function readComposerDefaults() {
  return composerDefaults({
    provider: getActiveProvider(),
    hasOpenRouterKey: Boolean(getOpenRouterApiKey()),
    orChatModel: getFunctionPrefs("chat")?.model || "",
    hasNvidiaKey: Boolean(getNvidiaApiKey()),
    nvidiaChatModel: getNvidiaModel(),
    geminiChatModel: getDefaultChatModel(),
    geminiImageModel: getDefaultImageModel(),
  });
}

const PROVIDER_OPTIONS = [
  { id: "gemini", label: "Gemini" },
  { id: "openrouter", label: "OpenRouter" },
  { id: "nvidia", label: "NVIDIA" },
];

export const AIComposer = memo(function AIComposer({
  prompts = PROMPTS,
  models,
  dictation = DICTATION,
  onSubmit,
  onStop,
  isGenerating = false,
  compact = false,
  placeholderOverride = "",
}) {
  useLanguage();
  const inputRef = useRef(null);
  const fileRef = useRef(null);
  const typing = useRef(0);
  const recognitionRef = useRef(null);
  const said = useRef(0);
  const nextId = useRef(0);

  const [text, setText] = useState("");
  const [files, setFiles] = useState([]);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [listening, setListening] = useState(false);
  const [promptIdx, setPromptIdx] = useState(0);
  // Provedor usado agora: só um fica ligado. Espelha o "Provedor ativo" de Modelos e roteadores.
  // With OpenRouter, the selector shows only the primary Chat model; with Gemini, the Gemini list.
  // A escolha do composer é a mesma de "Modelos e roteadores" (padrão de texto e de imagem) e
  // sobrevive a trocas de chat e de modo. Só muda por ação do usuário, ou quando ele muda em Configurações.
  const [provider, setProvider] = useState(() => readComposerDefaults().provider);
  const hasOpenRouterKey = Boolean(getOpenRouterApiKey());
  const openRouterActive = !models && provider === "openrouter" && hasOpenRouterKey;
  const hasNvidiaKey = Boolean(getNvidiaApiKey());
  const nvidiaActive = !models && provider === "nvidia" && hasNvidiaKey;
  const orPrimary = openRouterActive ? getFunctionPrefs("chat")?.model || "" : "";
  const nvidiaPrimary = nvidiaActive ? getNvidiaModel() : "";
  const listModels =
    models ||
    (nvidiaActive
      ? nvidiaPrimary
        ? [{ id: nvidiaPrimary, name: nvidiaPrimary, note: t("composer.nvidiaChatModel") }]
        : []
      : openRouterActive
        ? orPrimary
          ? [{ id: orPrimary, name: orPrimary, note: t("composer.orChatModel") }]
          : []
        : CHAT_MODELS);
  const [model, setModel] = useState(() =>
    models ? models[0]?.id || "Auto" : readComposerDefaults().model
  );
  const [imageModel, setImageModel] = useState(() => readComposerDefaults().imageModel);
  const applyDefaults = () => {
    const next = readComposerDefaults();
    setProvider(next.provider);
    setModel(next.model);
    setImageModel(next.imageModel);
  };
  // Outro composer (chat principal ou Canvas) ou a tela de Modelos mudou a escolha: acompanha.
  useEffect(() => subscribeModelPrefs(applyDefaults), []);
  const chooseProvider = (id) => {
    setActiveProvider(id);
    applyDefaults();
  };
  const chooseModel = (id) => {
    if (imageMode) {
      setImageModel(id);
      setDefaultImageModel(id);
      return;
    }
    setModel(id);
    if (nvidiaActive) setNvidiaModel(id);
    else if (!openRouterActive) setDefaultChatModel(id);
  };
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [research, setResearch] = useState(false);
  const [imageMode, setImageMode] = useState(false);

  const hasText = text.trim().length > 0;
  const hasDetectedUrl = useMemo(() => extractUrlsFromText(text).length > 0, [text]);
  const big =
    compact ||
    hover ||
    focus ||
    listening ||
    menu ||
    hasText ||
    files.length > 0 ||
    search ||
    research ||
    imageMode;

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const raf = requestAnimationFrame(() => {
      el.style.height = "auto";
      const minH = compact ? 36 : 40;
      const maxH = compact ? 140 : 210;
      el.style.height = `${Math.min(Math.max(el.scrollHeight, minH), maxH)}px`;
    });
    return () => cancelAnimationFrame(raf);
  }, [text, compact, big]);

  useEffect(() => {
    if (hasText || listening || placeholderOverride) return;
    const timer = setInterval(() => setPromptIdx((p) => (p + 1) % prompts.length), 3200);
    return () => clearInterval(timer);
  }, [hasText, listening, prompts.length, placeholderOverride]);

  useEffect(() => () => clearTimeout(typing.current), []);
  useEffect(
    () => () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignora
      }
    },
    []
  );

  const urls = useRef(new Set());
  useEffect(() => {
    const all = urls.current;
    return () => all.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const addFiles = async (e) => {
    const candidates = Array.from(e.target.files || []);
    e.target.value = "";

    const accepted = [];
    for (const file of candidates) {
      // Rejects unsupported formats and files over the limit before showing the attachment.
      const problem = getAttachmentProblem(file);
      if (problem) {
        toastStore.add({ text: problem, tone: "error", duration: 6000 });
        continue;
      }
      const descriptor = getFileDescriptor(file);
      if (descriptor.category === "office") {
        // Spreadsheets and documents are read now: a corrupt file errors immediately, not on send.
        try {
          const { notice } = await extractFileText(file);
          if (notice) toastStore.add({ text: `${file.name}: ${notice}`, tone: "warning", duration: 8000 });
        } catch (err) {
          toastStore.add({ text: `${file.name}: ${err.message}`, tone: "error", duration: 6000 });
          continue;
        }
      }
      if (getOcrEnabled() && (descriptor.category === "image" || descriptor.category === "pdf")) {
        // OCR local começa já ao anexar: quando a mensagem for enviada, o texto e as fontes já estão prontos.
        prefetchOcr(file, descriptor.category);
      }
      const url = descriptor.category === "image" ? URL.createObjectURL(file) : undefined;
      if (url) urls.current.add(url);
      accepted.push({ id: nextId.current++, file, url, descriptor });
    }
    if (accepted.length > 0) setFiles((f) => [...f, ...accepted]);
    inputRef.current?.focus();
  };

  const removeFile = (id) =>
    setFiles((f) => {
      const gone = f.find((a) => a.id === id);
      if (gone?.url) {
        URL.revokeObjectURL(gone.url);
        urls.current.delete(gone.url);
      }
      return f.filter((a) => a.id !== id);
    });

  const stopListening = () => {
    clearTimeout(typing.current);
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignora
    }
    recognitionRef.current = null;
    setListening(false);
  };

  const resetInput = (e) => {
    e?.stopPropagation();
    if (listening) stopListening();
    setText("");
    files.forEach((a) => {
      if (a.url) {
        URL.revokeObjectURL(a.url);
        urls.current.delete(a.url);
      }
    });
    setFiles([]);
    setSearch(false);
    setResearch(false);
    setImageMode(false);
    setMenu(false);
    inputRef.current?.focus();
  };

  const startListening = () => {
    const SpeechRecognition =
      typeof window !== "undefined" &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (SpeechRecognition) {
      try {
        const recognition = new SpeechRecognition();
        recognition.lang = "pt-BR";
        recognition.continuous = true;
        recognition.interimResults = true;
        const base = text.trim() ? `${text.trimEnd()} ` : "";

        recognition.onstart = () => setListening(true);
        recognition.onresult = (event) => {
          let transcript = "";
          for (let i = 0; i < event.results.length; i++) {
            transcript += event.results[i][0].transcript;
          }
          setText(base + transcript);
        };
        recognition.onerror = () => {
          recognitionRef.current = null;
          setListening(false);
        };
        recognition.onend = () => {
          recognitionRef.current = null;
          setListening(false);
        };

        recognitionRef.current = recognition;
        recognition.start();
        return;
      } catch {
        // Fallback demonstrativo abaixo
      }
    }

    setListening(true);
    const line = dictation[said.current++ % dictation.length];
    const base = text.trim() ? `${text.trimEnd()} ` : "";
    let i = 0;
    const tick = () => {
      i += 1;
      setText(base + line.slice(0, i));
      if (i < line.length) {
        const ch = line[i - 1];
        typing.current = window.setTimeout(
          tick,
          ch === " " ? 65 + Math.random() * 75 : ch === "," ? 190 : 20 + Math.random() * 24
        );
      } else {
        typing.current = window.setTimeout(() => setListening(false), 400);
      }
    };
    typing.current = window.setTimeout(tick, 650);
  };

  const send = (e) => {
    e?.preventDefault();
    if (isGenerating) {
      onStop?.();
      return;
    }
    if (!hasText && !files.length) return;
    if (listening) stopListening();

    onSubmit?.(
      text.trim(),
      files.map((a) => a.file),
      { model, imageModel, search, research, imageMode }
    );

    setText("");
    files.forEach((a) => a.url && URL.revokeObjectURL(a.url));
    setFiles([]);
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
      return;
    }
    if (e.key !== "Escape") return;
    if (menu) {
      setMenu(false);
      return;
    }
    if (listening) stopListening();
    inputRef.current?.blur();
  };

  const action = isGenerating || listening ? "stop" : hasText || files.length ? "send" : "mic";
  const btnSize = compact ? 36 : 40;
  const activeModelLabel = imageMode
    ? NANO_BANANA_MODELS.find((m) => m.id === imageModel)?.name || "Nano Banana 3"
    : listModels.find((m) => m.id === model)?.name || model || t("composer.chooseModel");

  return (
    <div onKeyDown={onKeyDown} className="relative w-full">
      {menu && <div className="fixed inset-0 z-20" onClick={() => setMenu(false)} />}

      <form
        onSubmit={send}
        className="relative z-30 mx-auto transition-[width] duration-200 ease-out"
        style={{
          width: compact ? "100%" : big ? "min(94vw, 660px)" : "min(92vw, 560px)",
        }}
      >
        <motion.div
          layout="position"
          transition={SPRING}
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
          onClick={() => inputRef.current?.focus()}
          className="relative cursor-text bg-white will-change-transform"
          style={{
            borderRadius: big ? (compact ? 22 : 26) : 30,
            padding: big ? (compact ? 10 : 12) : 8,
            boxShadow: big
              ? "0 0 0 1px rgb(0 0 0 / 0.06), 0 2px 6px rgb(0 0 0 / 0.04), 0 24px 48px -18px rgb(0 0 0 / 0.18)"
              : "0 0 0 1px rgb(0 0 0 / 0.06), 0 1px 2px rgb(0 0 0 / 0.04), 0 12px 28px -12px rgb(0 0 0 / 0.14)",
          }}
        >
          <AnimatePresence initial={false}>
            {files.length > 0 && (
              <motion.ul
                layout="position"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex flex-wrap gap-2 px-1 pb-2"
              >
                {files.map((a) => (
                  <motion.li
                    key={a.id}
                    layout
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    transition={{ duration: 0.18 }}
                    className="flex h-10 max-w-[230px] items-center gap-2 rounded-2xl bg-[#f3f3f1] pr-2 pl-1.5"
                  >
                    {a.url ? (
                      <img src={a.url} alt="" className="size-7 shrink-0 rounded-[9px] object-cover" />
                    ) : (
                      <span
                        className={cn(
                          "grid h-7 min-w-7 shrink-0 place-items-center rounded-[9px] border px-1 text-[9px] font-bold tracking-tight",
                          a.descriptor?.badgeBg || "border-neutral-200 bg-white text-neutral-700"
                        )}
                      >
                        {a.descriptor?.label || "TXT"}
                      </span>
                    )}
                    <span className="min-w-0 leading-tight">
                      <span className="block truncate text-[12px] font-medium">{a.file.name}</span>
                      <span className="block text-[10px] text-[#888]">
                        {a.descriptor?.label} · {formatFileSize(a.file.size)}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeFile(a.id);
                      }}
                      aria-label={t("composer.removeFile", { name: a.file.name })}
                      className="grid size-5 shrink-0 cursor-pointer place-items-center rounded-full text-[#888] transition-colors hover:bg-white hover:text-[#111]"
                    >
                      <X className="size-3" />
                    </button>
                  </motion.li>
                ))}
              </motion.ul>
            )}
          </AnimatePresence>

          <div
            className="grid items-center gap-x-2"
            style={{
              gridTemplateColumns: "auto auto auto 1fr auto",
              gridTemplateAreas: big
                ? '"input input input input input" "plus model tools . action"'
                : '"plus input input input action"',
              rowGap: big ? (compact ? 8 : 10) : 0,
            }}
          >
            <motion.div layout="position" transition={SPRING} className="relative min-w-0" style={{ gridArea: "input" }}>
              <textarea
                ref={inputRef}
                rows={1}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onFocus={() => setFocus(true)}
                onBlur={() => setFocus(false)}
                aria-label={t("composer.messageLabel")}
                autoComplete="off"
                className={cn(
                  "relative z-10 block w-full resize-none overflow-y-auto bg-transparent px-2 leading-relaxed outline-none",
                  compact ? "min-h-9 py-1.5 text-[14px]" : "min-h-10 py-2 text-[16px]"
                )}
              />
              {!text && (
                <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 left-2 flex items-center overflow-hidden">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span
                      key={listening ? "listening" : placeholderOverride || promptIdx}
                      initial={{ y: 12, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={{ y: -12, opacity: 0 }}
                      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                      className={cn("truncate text-[#9a9a96]", compact ? "text-[14px]" : "text-[16px]")}
                    >
                      {listening
                        ? t("composer.listening")
                        : placeholderOverride ||
                          (imageMode
                            ? t("composer.describeImage")
                            : t(prompts[promptIdx % prompts.length]))}
                    </motion.span>
                  </AnimatePresence>
                </div>
              )}
            </motion.div>

            <motion.div layout="position" transition={SPRING} style={{ gridArea: "plus" }}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  fileRef.current?.click();
                }}
                aria-label={t("composer.addFiles")}
                className="grid shrink-0 cursor-pointer place-items-center rounded-full bg-[#111] text-white transition-transform duration-150 active:scale-95"
                style={{ width: btnSize, height: btnSize }}
              >
                <Plus className={compact ? "size-4" : "size-5"} strokeWidth={2.2} />
              </button>
            </motion.div>
            <input
              ref={fileRef}
              type="file"
              accept={ACCEPT_ATTRIBUTE}
              multiple
              hidden
              onChange={addFiles}
            />

            <motion.div
              layout="position"
              initial={false}
              animate={big ? { opacity: 1, x: 0 } : { opacity: 0, x: -6 }}
              transition={{ duration: 0.2 }}
              inert={!big ? "" : undefined}
              className={cn("relative", !big && "pointer-events-none absolute")}
              style={{ gridArea: big ? "model" : undefined }}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenu((m) => !m);
                }}
                aria-haspopup="listbox"
                aria-expanded={menu}
                className={cn(
                  "flex cursor-pointer items-center gap-1 rounded-full font-medium text-[#333] transition-colors hover:bg-[#f3f3f1]",
                  compact ? "h-8 px-2.5 text-[12px]" : "h-9 px-3 text-[13px]"
                )}
              >
                <span className="max-w-[115px] truncate">{activeModelLabel}</span>
                <motion.span animate={{ rotate: menu ? 180 : 0 }} transition={{ duration: 0.2 }} className="grid">
                  <ChevronUp className="size-3.5 text-[#888]" strokeWidth={2.4} />
                </motion.span>
              </button>

              <AnimatePresence>
                {menu && (
                  <motion.ul
                    role="listbox"
                    aria-label={t("composer.modelLabel")}
                    initial={{ opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.97 }}
                    transition={{ duration: 0.16 }}
                    onClick={(e) => e.stopPropagation()}
                    className="absolute bottom-full left-0 z-40 mb-2.5 w-[264px] origin-bottom-left rounded-[20px] bg-white p-1.5 shadow-[0_0_0_1px_rgb(0_0_0/0.07),0_20px_40px_-14px_rgb(0_0_0/0.26)]"
                  >
                    {!models && !imageMode && (
                      <li role="presentation" className="mb-1 px-1 pt-0.5">
                        <div
                          role="radiogroup"
                          aria-label={t("composer.providerLabel")}
                          className="grid grid-cols-3 gap-1 rounded-[14px] bg-[#f3f3f1] p-1"
                        >
                          {PROVIDER_OPTIONS.map((p) => {
                            const on = provider === p.id;
                            const disabled =
                              (p.id === "openrouter" && !hasOpenRouterKey) || (p.id === "nvidia" && !hasNvidiaKey);
                            return (
                              <button
                                key={p.id}
                                type="button"
                                role="radio"
                                aria-checked={on}
                                disabled={disabled}
                                title={disabled ? t(p.id === "nvidia" ? "composer.addNvidiaKeyHint" : "composer.addOrKeyHint") : undefined}
                                onClick={() => chooseProvider(p.id)}
                                className={`rounded-[11px] px-2 py-1.5 text-[12px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                                  on ? "bg-[#111] text-white" : "text-[#555] hover:bg-white"
                                }`}
                              >
                                {p.label}
                              </button>
                            );
                          })}
                        </div>
                        {!hasOpenRouterKey && (
                          <p className="mt-1 px-1 text-[11px] text-[#888]">
                            {t("composer.openRouterKeyNeeded")}
                          </p>
                        )}
                      </li>
                    )}
                    {(imageMode ? NANO_BANANA_MODELS : listModels).map((m) => {
                      const selected = imageMode ? m.id === imageModel : m.id === model;
                      return (
                        <li key={m.id}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={selected}
                            onClick={() => {
                              chooseModel(m.id);
                              setMenu(false);
                              inputRef.current?.focus();
                            }}
                            className="flex w-full cursor-pointer items-center gap-3 rounded-[14px] px-3 py-2 text-left transition-colors hover:bg-[#f3f3f1]"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block text-[13px] font-medium text-[#111]">{m.name}</span>
                              <span className="block text-[11px] text-[#888]">{m.note}</span>
                            </span>
                            {selected && <Check className="size-4 shrink-0 text-[#111]" strokeWidth={2.4} />}
                          </button>
                        </li>
                      );
                    })}
                  </motion.ul>
                )}
              </AnimatePresence>
            </motion.div>

            <motion.div
              layout="position"
              initial={false}
              animate={big ? { opacity: 1, x: 0 } : { opacity: 0, x: -6 }}
              transition={{ duration: 0.2 }}
              inert={!big ? "" : undefined}
              className={cn("flex items-center gap-1", !big && "pointer-events-none absolute")}
              style={{ gridArea: big ? "tools" : undefined }}
            >
              <button
                type="button"
                aria-pressed={search}
                onClick={(e) => {
                  e.stopPropagation();
                  setSearch((s) => !s);
                  if (!search) setImageMode(false);
                }}
                title="Search"
                className={cn(
                  "flex cursor-pointer items-center gap-1 rounded-full font-medium transition-colors",
                  compact ? "h-7 px-2 text-[11px]" : "h-8 px-2.5 text-[12px]",
                  search
                    ? "bg-[#111] text-white"
                    : "text-[#444] shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)] hover:bg-[#f3f3f1]"
                )}
              >
                <Globe className={compact ? "size-3" : "size-3.5"} strokeWidth={2} />
                <span className={compact ? "hidden" : "hidden sm:inline"}>Search</span>
              </button>

              <button
                type="button"
                aria-pressed={research}
                onClick={(e) => {
                  e.stopPropagation();
                  setResearch((r) => !r);
                  if (!research) setImageMode(false);
                }}
                title="Research"
                className={cn(
                  "flex cursor-pointer items-center gap-1 rounded-full font-medium transition-colors",
                  compact ? "h-7 px-2 text-[11px]" : "h-8 px-2.5 text-[12px]",
                  research
                    ? "bg-[#111] text-white"
                    : "text-[#444] shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)] hover:bg-[#f3f3f1]"
                )}
              >
                <Telescope className={compact ? "size-3" : "size-3.5"} strokeWidth={2} />
                <span className={compact ? "hidden" : "hidden sm:inline"}>Research</span>
              </button>

              <button
                type="button"
                aria-pressed={imageMode}
                onClick={(e) => {
                  e.stopPropagation();
                  setImageMode((im) => !im);
                  if (!imageMode) {
                    setSearch(false);
                    setResearch(false);
                  }
                }}
                title={t("composer.imageNanoBanana")}
                className={cn(
                  "flex cursor-pointer items-center gap-1 rounded-full font-medium transition-colors",
                  compact ? "h-7 px-2 text-[11px]" : "h-8 px-2.5 text-[12px]",
                  imageMode
                    ? "bg-[#111] text-white"
                    : "text-[#444] shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)] hover:bg-[#f3f3f1]"
                )}
              >
                <ImageIcon className={compact ? "size-3" : "size-3.5"} strokeWidth={2} />
                <span className={compact ? "hidden" : "hidden sm:inline"}>{t("composer.image")}</span>
              </button>

              {hasDetectedUrl && (
                <span
                  title={t("composer.urlContextActive")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 font-medium text-blue-700",
                    compact ? "h-7 px-2 text-[10px]" : "h-8 px-2.5 text-[11px]"
                  )}
                >
                  <Link2 className="size-3" />
                  <span className="hidden sm:inline">URL</span>
                </span>
              )}
            </motion.div>

            <motion.div
              layout="position"
              transition={SPRING}
              className="flex items-center gap-2 justify-self-end"
              style={{ gridArea: "action" }}
            >
              <AnimatePresence>{listening && big && <VoiceBars />}</AnimatePresence>
              {(hasText || files.length > 0 || search || research || imageMode || listening) && (
                <button
                  type="button"
                  onClick={resetInput}
                  aria-label={t("composer.resetInput")}
                  title={t("composer.resetInput")}
                  className={cn(
                    "grid shrink-0 cursor-pointer place-items-center rounded-full text-[#777] transition-colors hover:bg-[#f3f3f1] hover:text-[#111]",
                    compact ? "size-7" : "size-8"
                  )}
                >
                  <RotateCcw className={compact ? "size-3.5" : "size-4"} strokeWidth={2.2} />
                </button>
              )}
              <button
                type={action === "send" ? "submit" : "button"}
                onClick={(e) => {
                  e.stopPropagation();
                  if (action === "stop") {
                    if (isGenerating) onStop?.();
                    else stopListening();
                  } else if (action === "mic") {
                    startListening();
                  }
                }}
                aria-label={action === "send" ? t("composer.send") : action === "stop" ? t("composer.stop") : t("composer.voiceInput")}
                className="relative grid shrink-0 cursor-pointer place-items-center rounded-full bg-[#111] text-white transition-transform duration-150 active:scale-95"
                style={{ width: btnSize, height: btnSize }}
              >
                {listening && (
                  <motion.span
                    aria-hidden
                    className="absolute inset-0 rounded-full bg-[#111]"
                    animate={{ scale: [1, 1.45], opacity: [0.3, 0] }}
                    transition={{ duration: 1.1, repeat: Infinity, ease: "easeOut" }}
                  />
                )}
                {action === "send" ? (
                  <ArrowUp className={compact ? "size-4" : "size-5"} strokeWidth={2.4} />
                ) : action === "stop" ? (
                  <Square className="size-3.5 fill-current" />
                ) : (
                  <Mic className={compact ? "size-4" : "size-5"} strokeWidth={2.2} />
                )}
              </button>
            </motion.div>
          </div>
        </motion.div>
      </form>
    </div>
  );
});

/**
 * Bolha individual de mensagem no fluxo do chat:
 * - For the user: allows inline editing of the sent prompt and reprocessing.
 * - For the assistant: shows model badges, quick table extraction, generated images, sources, TTS audio, and a shortcut to the Canvas.
 */

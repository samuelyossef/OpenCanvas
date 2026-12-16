/**
 * Registro de eventos do app para diagnóstico (chamadas de modelo, fallbacks, anexos, Canvas).
 *
 * Fica só no navegador: memória + localStorage, com no máximo LOG_LIMIT eventos (os mais antigos saem primeiro).
 *
 * Privacidade, por construção:
 * - nunca recebe nem guarda chaves de API, cabeçalhos Authorization nem texto de mensagens;
 * - anexos entram só como metadados (nome, tipo e tamanho), via attachmentMeta();
 * - sanitizeValue() ainda mascara segredos conhecidos em qualquer texto e omite campos de conteúdo
 *   (prompt, parts, base64...) caso algum chamador os passe por engano.
 */

export const LOG_LIMIT = 500;
export const LOG_STORAGE_KEY = "espaco_branco_logs_v1";
export const LOG_ENABLED_KEY = "espaco_branco_logs_enabled_v1";
export const LOG_LEVELS = ["info", "warn", "error"];
export const LOG_CATEGORIES = ["chat", "imagem", "decisions", "preencher", "anexo", "canvas", "voz", "app"];

const MASK = "[mascarado]";
const OMITTED = "[omitido]";
const MAX_STRING = 400;
const MAX_MESSAGE = 300;
const MAX_DEPTH = 4;
const MAX_ITEMS = 20;

// Campos cujo valor é sempre um segredo.
const SECRET_KEY = /api[-_ ]?key|apikey|authorization|secret|password|senha|cookie|bearer|chave|auth[-_]?token|access[-_]?token|refresh[-_]?token|^token$/i;
// Campos que carregam conteúdo do usuário, do modelo ou dados binários.
const CONTENT_KEYS = new Set([
  "content", "contents", "parts", "text", "prompt", "messages", "history", "body", "input",
  "input_references", "inputReferences", "systemInstruction", "system", "instruction", "instructions",
  "base64", "b64_json", "inlineData", "inline_data", "image_url", "data", "raw", "state", "questions", "answers",
  "previousImageBase64", "previousImageMimeType", "thoughts", "userMessage", "reply",
]);

const SECRET_PATTERNS = [
  [/data:[a-z]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi, "[base64 omitido]"],
  [/AIza[0-9A-Za-z_-]{20,}/g, MASK],
  [/sk-[A-Za-z0-9_-]{12,}/g, MASK],
  [/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, `Bearer ${MASK}`],
  [/([?&](?:key|api_key|apikey|access_token)=)[^&\s"']+/gi, `$1${MASK}`],
  [/[A-Za-z0-9+/=]{200,}/g, "[omitido]"],
];

let storageOverride = undefined;
let events = null;
let enabledCache = null;
let counter = 0;
const listeners = new Set();

function getStorage() {
  if (storageOverride !== undefined) return storageOverride;
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

/** Troca o armazenamento (usado pelos testes). Passe null para ficar só na memória. */
export function setLogStorage(storage) {
  storageOverride = storage;
  events = null;
  enabledCache = null;
}

export function maskString(value) {
  let text = String(value ?? "");
  for (const [pattern, replacement] of SECRET_PATTERNS) text = text.replace(pattern, replacement);
  return text.length > MAX_STRING ? `${text.slice(0, MAX_STRING)}…` : text;
}

/** Copia um valor para o registro: mascara segredos, omite conteúdo e limita tamanho e profundidade. */
export function sanitizeValue(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return maskString(value);
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value;
  if (value instanceof Error) return maskString(value.message);
  if (typeof value !== "object") return undefined;
  if (depth >= MAX_DEPTH) return "[…]";
  if (Array.isArray(value)) {
    return value.slice(0, MAX_ITEMS).map((item) => sanitizeValue(item, depth + 1));
  }
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    if (SECRET_KEY.test(key)) out[key] = MASK;
    else if (CONTENT_KEYS.has(key)) out[key] = OMITTED;
    else out[key] = sanitizeValue(item, depth + 1);
  }
  return out;
}

/** Metadados de anexos: nome, tipo e tamanho. Nunca o conteúdo. */
export function attachmentMeta(files = []) {
  return (Array.isArray(files) ? files : []).map((file) => ({
    nome: file?.name ?? "",
    tipo: file?.type ?? "",
    tamanho: Number.isFinite(file?.size) ? file.size : null,
  }));
}

/** Tempo decorrido em milissegundos desde `start` (valor de performance.now() ou Date.now()). */
export function elapsedMs(start) {
  const now = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
  return Math.round(now - start);
}

export function nowMark() {
  return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
}

function normalizeLevel(level) {
  return LOG_LEVELS.includes(level) ? level : "info";
}

function loadEvents() {
  if (events) return events;
  events = [];
  const storage = getStorage();
  try {
    const raw = storage?.getItem(LOG_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) {
      events = parsed.filter((e) => e && typeof e === "object" && typeof e.message === "string").slice(-LOG_LIMIT);
    }
  } catch {
    events = [];
  }
  return events;
}

function saveEvents() {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(LOG_STORAGE_KEY, JSON.stringify(events));
  } catch {
    // Cota cheia: descarta a metade mais antiga e tenta uma vez.
    try {
      events = events.slice(Math.floor(events.length / 2));
      storage.setItem(LOG_STORAGE_KEY, JSON.stringify(events));
    } catch {
      /* sem armazenamento disponível: segue só na memória */
    }
  }
}

function notify() {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      /* um ouvinte com erro não pode quebrar o app */
    }
  }
}

export function isLogEnabled() {
  if (enabledCache !== null) return enabledCache;
  let value = true;
  try {
    const stored = getStorage()?.getItem(LOG_ENABLED_KEY);
    if (stored === "0") value = false;
  } catch {
    /* padrão: ligado */
  }
  enabledCache = value;
  return value;
}

/** Liga ou desliga o registro. Desligar não apaga o que já foi gravado. */
export function setLogEnabled(enabled) {
  enabledCache = Boolean(enabled);
  try {
    getStorage()?.setItem(LOG_ENABLED_KEY, enabledCache ? "1" : "0");
  } catch {
    /* sem armazenamento: vale só nesta sessão */
  }
  notify();
}

/** Registra um evento. Nunca lança erro: falha de log não pode derrubar uma chamada de modelo. */
export function logEvent({ level = "info", category = "app", message = "", details } = {}) {
  if (!isLogEnabled()) return null;
  try {
    const list = loadEvents();
    counter += 1;
    const event = {
      id: `${Date.now().toString(36)}-${counter.toString(36)}`,
      time: new Date().toISOString(),
      level: normalizeLevel(level),
      category: String(category || "app").slice(0, 40),
      message: maskString(message).slice(0, MAX_MESSAGE),
    };
    if (details !== undefined) {
      const clean = sanitizeValue(details);
      if (clean !== undefined) event.details = clean;
    }
    list.push(event);
    if (list.length > LOG_LIMIT) list.splice(0, list.length - LOG_LIMIT);
    saveEvents();
    notify();
    return event;
  } catch {
    return null;
  }
}

/** Eventos do mais recente para o mais antigo. */
export function getLogEvents() {
  return [...loadEvents()].reverse();
}

export function clearLogEvents() {
  loadEvents().length = 0;
  saveEvents();
  notify();
}

/** Assina mudanças no registro (para a tela atualizar ao vivo). Devolve a função para cancelar. */
export function subscribeLogs(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Filtra por nível, categoria e texto (mensagem e detalhes). `all` ou vazio não filtra. */
export function filterLogEvents(list, { level = "all", category = "all", query = "" } = {}) {
  const needle = String(query || "").trim().toLowerCase();
  return list.filter((event) => {
    if (level !== "all" && event.level !== level) return false;
    if (category !== "all" && event.category !== category) return false;
    if (!needle) return true;
    const haystack = `${event.message} ${event.category} ${event.details ? JSON.stringify(event.details) : ""}`;
    return haystack.toLowerCase().includes(needle);
  });
}

export function formatLogsAsText(list) {
  return list
    .map((event) => {
      const head = `${event.time} ${event.level.toUpperCase()} [${event.category}] ${event.message}`;
      return event.details ? `${head}\n  ${JSON.stringify(sanitizeValue(event.details))}` : head;
    })
    .join("\n");
}

export function formatLogsAsJson(list) {
  return JSON.stringify(
    { app: "espaço.branco", exportedAt: new Date().toISOString(), count: list.length, events: list.map((e) => sanitizeValue(e)) },
    null,
    2
  );
}

/** Nome de arquivo com data e hora, por exemplo espaco-branco-logs-20261216-101500.json. */
export function logFileName(extension) {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  return `espaco-branco-logs-${stamp}.${extension}`;
}

/** Registra uma falha (ou cancelamento) de uma operação, com tempo decorrido e status HTTP quando houver. */
export function logFailure(category, label, err, startedAt, details = {}) {
  const cancelled = err?.name === "AbortError";
  logEvent({
    level: cancelled ? "warn" : "error",
    category,
    message: cancelled ? `${label} cancelado` : `${label} falhou: ${err?.message || String(err)}`,
    details: { ...details, status: err?.status, duracaoMs: elapsedMs(startedAt) },
  });
}

/** Envolve uma operação: registra início, conclusão (com duração) ou falha. */
export async function traced(category, label, run, details = {}) {
  const startedAt = nowMark();
  logEvent({ category, message: `${label} iniciado`, details });
  try {
    const result = await run();
    logEvent({ category, message: `${label} concluído`, details: { ...details, duracaoMs: elapsedMs(startedAt) } });
    return result;
  } catch (err) {
    logFailure(category, label, err, startedAt, details);
    throw err;
  }
}

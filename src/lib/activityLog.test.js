import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  LOG_LIMIT,
  LOG_STORAGE_KEY,
  attachmentMeta,
  clearLogEvents,
  filterLogEvents,
  formatLogsAsJson,
  formatLogsAsText,
  getLogEvents,
  isLogEnabled,
  logEvent,
  maskString,
  sanitizeValue,
  setLogEnabled,
  setLogStorage,
  subscribeLogs,
} from "./activityLog.js";

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    raw: map,
  };
}

let storage;

beforeEach(() => {
  storage = fakeStorage();
  setLogStorage(storage);
  setLogEnabled(true);
  clearLogEvents();
});

test("mascara chaves de API conhecidas em texto", () => {
  assert.equal(maskString("chave AIzaSyD1234567890abcdefghijKLMN usada"), "chave [mascarado] usada");
  assert.equal(maskString("sk-or-v1-abcdef1234567890abcdef"), "[mascarado]");
  assert.equal(maskString("GET ?key=AIzaSyXYZ-123456789012345678"), "GET ?key=[mascarado]");
  assert.equal(maskString("Bearer sk-or-v1-segredo123456"), "Bearer [mascarado]");
});

test("omite base64 e campos de conteúdo ao copiar detalhes", () => {
  const clean = sanitizeValue({
    modelo: "gemini-2.5-flash",
    contents: [{ parts: [{ text: "minha mensagem privada" }] }],
    prompt: "texto do usuário",
    imagem: "data:image/png;base64,iVBORw0KGgo=",
    headers: { Authorization: "Bearer sk-or-v1-segredo123456" },
    apiKey: "AIzaSyD1234567890abcdefghijKLMN",
  });
  assert.equal(clean.modelo, "gemini-2.5-flash");
  assert.equal(clean.contents, "[omitido]");
  assert.equal(clean.prompt, "[omitido]");
  assert.equal(clean.imagem, "[base64 omitido]");
  assert.equal(clean.headers.Authorization, "[mascarado]");
  assert.equal(clean.apiKey, "[mascarado]");
  assert.doesNotMatch(JSON.stringify(clean), /minha mensagem|segredo123|AIzaSy/);
});

test("contagem de tokens não é tratada como segredo", () => {
  const clean = sanitizeValue({ promptTokenCount: 120, candidatesTokenCount: 80, tokens: 200 });
  assert.deepEqual(clean, { promptTokenCount: 120, candidatesTokenCount: 80, tokens: 200 });
});

test("anexos entram só como nome, tipo e tamanho", () => {
  const meta = attachmentMeta([{ name: "plano.xlsx", type: "application/vnd.ms-excel", size: 2048, text: "conteúdo secreto" }]);
  assert.deepEqual(meta, [{ nome: "plano.xlsx", tipo: "application/vnd.ms-excel", tamanho: 2048 }]);
  assert.doesNotMatch(JSON.stringify(meta), /conteúdo secreto/);
});

test("registra evento com nível, categoria, hora e detalhes mascarados", () => {
  const event = logEvent({
    level: "warn",
    category: "chat",
    message: "Tentou modelo-a (429); passando para modelo-b.",
    details: { status: 429, modelo: "modelo-a", apiKey: "AIzaSyD1234567890abcdefghijKLMN" },
  });
  assert.equal(event.level, "warn");
  assert.equal(event.category, "chat");
  assert.ok(!Number.isNaN(Date.parse(event.time)));
  assert.equal(event.details.apiKey, "[mascarado]");
  assert.equal(getLogEvents()[0].message, event.message);
});

test("nível desconhecido vira info e mensagem longa é cortada", () => {
  const event = logEvent({ level: "critical", message: "x".repeat(2000) });
  assert.equal(event.level, "info");
  assert.ok(event.message.length <= 301);
});

test("mantém no máximo 500 eventos, descartando os mais antigos", () => {
  for (let i = 0; i < LOG_LIMIT + 30; i += 1) logEvent({ message: `evento ${i}` });
  const list = getLogEvents();
  assert.equal(list.length, LOG_LIMIT);
  assert.equal(list[0].message, `evento ${LOG_LIMIT + 29}`);
  assert.equal(list[list.length - 1].message, "evento 30");
  const saved = JSON.parse(storage.getItem(LOG_STORAGE_KEY));
  assert.equal(saved.length, LOG_LIMIT);
});

test("persiste no localStorage e recarrega ao reiniciar", () => {
  logEvent({ category: "anexo", message: "Anexo lido: relatorio.docx" });
  setLogStorage(storage);
  const reloaded = getLogEvents();
  assert.equal(reloaded.length, 1);
  assert.equal(reloaded[0].message, "Anexo lido: relatorio.docx");
});

test("ignora entradas corrompidas no armazenamento", () => {
  storage.setItem(LOG_STORAGE_KEY, JSON.stringify([{ message: "ok" }, null, 42, { sem: "mensagem" }]));
  setLogStorage(storage);
  assert.deepEqual(getLogEvents().map((e) => e.message), ["ok"]);
});

test("desligar o registro impede novos eventos, mas mantém os antigos", () => {
  logEvent({ message: "antes" });
  setLogEnabled(false);
  assert.equal(isLogEnabled(), false);
  assert.equal(logEvent({ message: "depois" }), null);
  assert.deepEqual(getLogEvents().map((e) => e.message), ["antes"]);
  assert.equal(storage.getItem("espaco_branco_logs_enabled_v1"), "0");
});

test("o estado ligado/desligado é lido do armazenamento", () => {
  storage.setItem("espaco_branco_logs_enabled_v1", "0");
  setLogStorage(storage);
  assert.equal(isLogEnabled(), false);
});

test("ouvintes são avisados e podem cancelar a assinatura", () => {
  let calls = 0;
  const unsubscribe = subscribeLogs(() => {
    calls += 1;
  });
  logEvent({ message: "a" });
  unsubscribe();
  logEvent({ message: "b" });
  assert.equal(calls, 1);
});

test("filtra por nível, categoria e texto", () => {
  logEvent({ level: "info", category: "chat", message: "resposta ok", details: { modelo: "gemini-x" } });
  logEvent({ level: "error", category: "imagem", message: "falhou" });
  logEvent({ level: "warn", category: "chat", message: "429 no modelo-a" });
  const list = getLogEvents();
  assert.equal(filterLogEvents(list, { level: "error" }).length, 1);
  assert.equal(filterLogEvents(list, { category: "chat" }).length, 2);
  assert.equal(filterLogEvents(list, { query: "GEMINI-X" }).length, 1);
  assert.equal(filterLogEvents(list, { level: "warn", category: "chat", query: "429" }).length, 1);
  assert.equal(filterLogEvents(list).length, 3);
});

test("exporta como JSON e texto sem segredos", () => {
  logEvent({ category: "chat", message: "chamada", details: { apiKey: "AIzaSyD1234567890abcdefghijKLMN", status: 200 } });
  const list = getLogEvents();
  const json = formatLogsAsJson(list);
  const text = formatLogsAsText(list);
  assert.equal(JSON.parse(json).count, 1);
  assert.doesNotMatch(json + text, /AIzaSy/);
  assert.match(text, /INFO \[chat\] chamada/);
});

test("limpar apaga os eventos e o armazenamento reflete isso", () => {
  logEvent({ message: "um" });
  clearLogEvents();
  assert.equal(getLogEvents().length, 0);
  assert.equal(JSON.parse(storage.getItem(LOG_STORAGE_KEY)).length, 0);
});

test("sem localStorage o registro segue só na memória", () => {
  setLogStorage(null);
  logEvent({ message: "só na memória" });
  assert.equal(getLogEvents()[0].message, "só na memória");
});

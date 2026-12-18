import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isGoogleMcpRequested,
  selectActiveGoogleMcpServers,
  GOOGLE_MCP_SERVERS,
} from "./googleMcp.js";

const ids = (list) => list.map((srv) => srv.id);
const enabledAll = {
  geminiDocs: true,
  drive: true,
  gmail: true,
  calendar: true,
  docs: true,
  sheets: true,
};
const connectedAccount = { googleAccount: { email: "sam@example.com" } };

test("pedido comum não ativa nenhum servidor MCP", () => {
  const selected = selectActiveGoogleMcpServers({
    prompt: "Escreva um poema curto sobre o mar",
    mcpEnabledApps: enabledAll,
    mcpConfig: connectedAccount,
  });
  assert.deepEqual(ids(selected), []);
});

test("Gemini Docs entra só quando o pedido fala de Gemini/AI Studio/MCP e está ativado", () => {
  const selected = selectActiveGoogleMcpServers({
    prompt: "Como usar a Decisions API no AI Studio?",
    mcpEnabledApps: { geminiDocs: true },
    mcpConfig: {},
  });
  assert.deepEqual(ids(selected), ["geminiDocs"]);
});

test("Gemini Docs desativado não entra mesmo com pedido relevante", () => {
  const selected = selectActiveGoogleMcpServers({
    prompt: "Qual a documentação do Gemini para function calling?",
    mcpEnabledApps: { geminiDocs: false },
    mcpConfig: {},
  });
  assert.deepEqual(ids(selected), []);
});

test("servidores do Google Workspace não entram sem conta vinculada", () => {
  const selected = selectActiveGoogleMcpServers({
    prompt: "Mostre minha agenda de amanhã e as planilhas do Drive",
    mcpEnabledApps: enabledAll,
    mcpConfig: { googleAccount: null },
  });
  assert.deepEqual(ids(selected), []);
});

test("servidor do Workspace entra quando há conta, está ativo e o pedido precisa dele", () => {
  const selected = selectActiveGoogleMcpServers({
    prompt: "Crie um rascunho de e-mail para o cliente",
    mcpEnabledApps: enabledAll,
    mcpConfig: connectedAccount,
  });
  assert.deepEqual(ids(selected), ["gmail"]);
});

test("pedido de agenda não traz Gmail, Drive ou Planilhas junto", () => {
  const selected = selectActiveGoogleMcpServers({
    prompt: "O que tenho na agenda hoje?",
    mcpEnabledApps: enabledAll,
    mcpConfig: connectedAccount,
  });
  assert.deepEqual(ids(selected), ["calendar"]);
});

test("pedido pode precisar de mais de um servidor conectado", () => {
  const selected = selectActiveGoogleMcpServers({
    prompt: "Leia a planilha do Google Sheets e resuma o documento do Google Docs",
    mcpEnabledApps: enabledAll,
    mcpConfig: connectedAccount,
  });
  assert.deepEqual(ids(selected).sort(), ["docs", "sheets"]);
});

test("palavras soltas como 'hard drive' ou 'planilha' de teoria não disparam servidores", () => {
  assert.equal(isGoogleMcpRequested(GOOGLE_MCP_SERVERS.find((s) => s.id === "drive"), "Comprei um hard drive novo"), false);
  assert.equal(isGoogleMcpRequested(GOOGLE_MCP_SERVERS.find((s) => s.id === "sheets"), "Explique a teoria da relatividade"), false);
});

test("isGoogleMcpRequested aceita prompt vazio ou ausente", () => {
  const drive = GOOGLE_MCP_SERVERS.find((s) => s.id === "drive");
  assert.equal(isGoogleMcpRequested(drive, ""), false);
  assert.equal(isGoogleMcpRequested(drive), false);
  assert.equal(isGoogleMcpRequested(drive, null), false);
});

// Apps conectados no chat, pelo Composio. O modelo só chama as duas ferramentas declaradas aqui:
// app_search_tools acha a ferramenta de um app; app_run_tool a executa. Leituras rodam sozinhas;
// qualquer ação que crie, envie, altere ou apague fica pendente até a pessoa confirmar no chat.
import { t } from "../i18n/index.js";
import { getComposioApiKey } from "../config/apiKey.js";
import { getAppsChatEnabled } from "../config/composioPrefs.js";
import { executeComposioTool, searchComposioTools } from "./composio.js";

export const MAX_APP_TOOL_STEPS = 4;
const MAX_RESULT_CHARS = 8000;
const MAX_ARGUMENTS_CHARS = 20000;
const MAX_SUMMARY_DETAIL_CHARS = 500;
const TOOL_SLUG_PATTERN = /^[A-Za-z0-9_]{3,100}$/;
const TOOLKIT_PATTERN = /^[a-z0-9_-]{1,64}$/i;

/** Tells the model which tools reach the person's apps; without it the model may say it has no access. */
export const APP_SYSTEM_NOTE =
  "A pessoa conectou apps ao chat pelo Composio (por exemplo Gmail, GitHub, Google Calendar, Slack). " +
  "Para usar um app, primeiro chame app_search_tools para achar a ferramenta e os argumentos certos; depois chame app_run_tool com o slug devolvido. " +
  "Quando ela pedir algo que esses apps resolvem (e-mails, agenda, repositórios, tarefas, arquivos, mensagens), use as ferramentas antes de responder. " +
  "Nunca diga que não tem acesso a um app conectado sem tentar. Se a ferramenta devolver erro, por exemplo app não conectado, explique o erro em português.";

/** Gemini-style declarations; the OpenRouter path converts them to JSON Schema. */
export const APP_TOOLS = [
  {
    name: "app_search_tools",
    description:
      "Procura, entre os apps conectados da pessoa, a ferramenta certa para uma tarefa (ex.: 'buscar e-mails', 'listar issues', 'criar evento'). Devolve os slugs das ferramentas e os nomes exatos dos argumentos aceitos. Use antes de app_run_tool quando não souber o slug ou os argumentos.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: { type: "STRING", description: "O que a ferramenta precisa fazer, em inglês ou português." },
        toolkit: { type: "STRING", description: "Opcional: slug do app, como gmail, github, slack, googlecalendar." },
      },
      required: ["query"],
    },
  },
  {
    name: "app_run_tool",
    description:
      "Executa uma ferramenta de um app conectado, pelo slug devolvido por app_search_tools. Leituras rodam sozinhas. Ações que criam, enviam, alteram ou apagam só rodam depois que a pessoa confirmar no chat. Na dúvida, trate como ação que altera: não diga que fez algo antes da confirmação.",
    parameters: {
      type: "OBJECT",
      properties: {
        tool_slug: { type: "STRING", description: "Slug da ferramenta, ex.: GMAIL_FETCH_EMAILS." },
        arguments_json: {
          type: "STRING",
          description: 'Argumentos da ferramenta como objeto JSON em texto, ex.: {"query":"from:ana"}. Use {} se não houver.',
        },
      },
      required: ["tool_slug"],
    },
  },
];

/** Declarations sent to the model. */
export function appToolDeclarations() {
  return APP_TOOLS.map(({ name, description, parameters }) => ({ name, description, parameters }));
}

/** Declarations for this request, or null without a Composio key or when the person has not turned the chat switch on. */
export function appChatTools() {
  if (!getComposioApiKey() || !getAppsChatEnabled()) return null;
  return appToolDeclarations();
}

// Um slug é leitura quando traz um verbo de leitura e nenhum verbo de escrita. Na dúvida, é escrita.
const READ_TOKENS = new Set(["GET", "FETCH", "LIST", "SEARCH", "FIND", "READ", "QUERY", "SHOW", "RETRIEVE", "COUNT", "VIEW", "DOWNLOAD", "LOOKUP"]);
const WRITE_TOKENS = new Set([
  "CREATE", "SEND", "DELETE", "REMOVE", "UPDATE", "ADD", "PATCH", "POST", "PUT", "REPLY", "REPLACE", "MOVE", "ARCHIVE",
  "TRASH", "CANCEL", "SET", "INVITE", "SUBMIT", "EXECUTE", "CLOSE", "MERGE", "UPLOAD", "COMMENT", "FORWARD", "MARK",
  "LABEL", "INSERT", "APPEND", "WRITE", "RESPOND", "BOOK", "SCHEDULE", "PUBLISH", "ENABLE", "DISABLE", "ASSIGN", "SAVE",
  "SHARE", "COPY", "RENAME", "EDIT", "IMPORT", "FLAG", "SUBSCRIBE", "UNSUBSCRIBE", "START", "STOP", "RUN", "TRIGGER",
  "PAY", "REFUND", "TRANSFER", "BUY", "ORDER", "CHECKOUT", "APPROVE", "REJECT", "DRAFT", "ACCEPT", "DECLINE", "RSVP",
]);

/** "read" only for a clear read slug; "write" for everything else. */
export function classifyTool(slug) {
  const tokens = String(slug || "").toUpperCase().split("_");
  if (tokens.some((token) => WRITE_TOKENS.has(token))) return "write";
  if (tokens.some((token) => READ_TOKENS.has(token))) return "read";
  return "write";
}

function requiredText(value, max, label) {
  const clean = String(value ?? "").trim();
  if (!clean) throw new Error(`${label} is required`);
  if (clean.length > max) throw new Error(`${label} is too long`);
  return clean;
}

function parseArguments(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === "") return {};
  const text = String(raw);
  if (text.length > MAX_ARGUMENTS_CHARS) throw new Error("arguments_json is too long");
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("arguments_json is not valid JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("arguments_json must be an object");
  return parsed;
}

// The model sometimes names an e-mail argument "to" or "recipient", and Composio ignores a name it does not know.
// These apps need a real recipient, so the names are mapped here and a missing recipient stops the call.
const EMAIL_SLUGS = new Set(["GMAIL_SEND_EMAIL", "GMAIL_CREATE_EMAIL_DRAFT"]);
const RECIPIENT_ALIASES = ["to", "recipient", "recipients", "email", "to_email", "recipient_address"];
const EMAIL_PATTERN = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

/** Maps the recipient argument to recipient_email for the e-mail actions. Throws if no valid address is given. */
export function normalizeArgs(slug, args) {
  if (!EMAIL_SLUGS.has(String(slug).toUpperCase())) return args;
  const out = { ...args };
  if (out.recipient_email === undefined) {
    const alias = RECIPIENT_ALIASES.find((key) => out[key] !== undefined);
    if (alias) out.recipient_email = out[alias];
  }
  for (const key of RECIPIENT_ALIASES) delete out[key];
  const address = String(out.recipient_email ?? "").trim();
  if (!address) throw new Error("recipient_email is required for an e-mail action");
  if (!EMAIL_PATTERN.test(address)) throw new Error("recipient_email is not an e-mail address");
  out.recipient_email = address;
  return out;
}

/** Validates the model's call. Returns what to run: a search, or a tool with its arguments. Throws with a short reason. */
export function prepareAppCall(name, rawArgs) {
  const input = rawArgs && typeof rawArgs === "object" ? rawArgs : {};

  if (name === "app_search_tools") {
    const query = requiredText(input.query, 500, "query");
    const toolkit = input.toolkit ? String(input.toolkit).trim() : "";
    if (toolkit && !TOOLKIT_PATTERN.test(toolkit)) throw new Error("toolkit is invalid");
    return { kind: "read", name, action: "search", query, toolkits: toolkit ? [toolkit] : undefined };
  }

  if (name === "app_run_tool") {
    const slug = requiredText(input.tool_slug, 100, "tool_slug");
    if (!TOOL_SLUG_PATTERN.test(slug)) throw new Error("tool_slug is invalid");
    const args = normalizeArgs(slug, parseArguments(input.arguments_json));
    if (classifyTool(slug) === "read") return { kind: "read", name, action: "execute", slug, args };
    const details = JSON.stringify(args);
    const summary = t("apps.summaryRun", {
      tool: slug,
      details: details.length > MAX_SUMMARY_DETAIL_CHARS ? `${details.slice(0, MAX_SUMMARY_DETAIL_CHARS)}…` : details,
    });
    return { kind: "write", name, action: "execute", slug, args, summary };
  }

  throw new Error(`Unknown tool: ${name}`);
}

/** A write waiting for the person's confirmation. Throws if the call is not a valid write. */
export function pendingAppAction(call, id) {
  const prepared = prepareAppCall(call.name, call.args);
  if (prepared.kind !== "write") throw new Error("not a write action");
  return { id, name: prepared.name, slug: prepared.slug, args: prepared.args, summary: prepared.summary, status: "pending" };
}

/** Keeps the fields a person needs from one message: id, subject, sender, date and a short snippet. */
function compactMessage(message, snippetMax) {
  if (!message || typeof message !== "object") return message;
  const pick = (...keys) => {
    for (const key of keys) {
      const value = message[key];
      if (value !== undefined && value !== null && value !== "") return value;
    }
    return undefined;
  };
  const snippet = pick("snippet", "preview");
  const compact = {
    id: pick("messageId", "id"),
    threadId: pick("threadId"),
    subject: pick("subject"),
    from: pick("sender", "from"),
    date: pick("messageTimestamp", "date", "internalDate"),
    snippet: snippetMax > 0 && typeof snippet === "string" ? snippet.slice(0, snippetMax) : undefined,
  };
  return Object.fromEntries(Object.entries(compact).filter(([, v]) => v !== undefined));
}

function limitJson(value) {
  const json = JSON.stringify(value ?? null) ?? "null";
  if (json.length <= MAX_RESULT_CHARS) return value ?? null;
  return { truncated: true, text: json.slice(0, MAX_RESULT_CHARS) };
}

/** The most messages that fit, with shorter snippets first, so a cut never breaks the JSON. */
function fitMessages(value) {
  const messages = value.messages;
  for (const snippetMax of [200, 80, 0]) {
    for (let shown = messages.length; shown > 0; shown -= 1) {
      const candidate = {
        ...value,
        count: messages.length,
        shown,
        messages: messages.slice(0, shown).map((message) => compactMessage(message, snippetMax)),
      };
      if (JSON.stringify(candidate).length <= MAX_RESULT_CHARS) return candidate;
    }
  }
  return { ...value, count: messages.length, shown: 0, messages: [] };
}

/**
 * Keeps what goes back to the model small. A message list returns a count, how many are shown,
 * and a compact list, so the model can count and list them without full bodies cutting the JSON.
 */
export function limitResult(value) {
  if (value && typeof value === "object" && Array.isArray(value.messages)) return fitMessages(value);
  return limitJson(value);
}

/**
 * Decides what the chat does with the model's function calls:
 * "confirm" stops the loop with a pending write, "answer" runs the reads, "done" means no calls.
 */
export function nextAppStep(modelParts = [], id = "app-action") {
  const calls = modelParts.filter((part) => part.functionCall).map((part) => part.functionCall);
  if (calls.length === 0) return { kind: "done" };
  for (const call of calls) {
    let prepared = null;
    try {
      prepared = prepareAppCall(call.name, call.args);
    } catch {
      // Invalid call: the model gets the reason below and can try again with valid data.
    }
    if (prepared?.kind === "write") return { kind: "confirm", pendingAction: pendingAppAction(call, id) };
  }
  return { kind: "answer", calls };
}

/** Runs one read-only call and returns the object sent back to the model. Never runs a write. */
export async function runAppRead(call, { signal, search = searchComposioTools, execute = executeComposioTool } = {}) {
  let prepared;
  try {
    prepared = prepareAppCall(call.name, call.args);
  } catch (error) {
    return { error: `Not run: ${error.message}` };
  }
  if (prepared.kind !== "read") {
    return { error: "Not run: this action needs the person's confirmation in the chat." };
  }
  try {
    if (prepared.action === "search") {
      const results = await search(prepared.query, prepared.toolkits, { signal });
      return { result: limitResult({ results: Array.isArray(results) ? results : [] }) };
    }
    const out = await execute(prepared.slug, prepared.args, { signal });
    if (out?.error) return { error: String(out.error) };
    return { result: limitResult(out?.data ?? null) };
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    return { error: error?.message || "App call failed" };
  }
}

/** Runs an action the person has confirmed. Throws if Composio reports an error. */
export async function runConfirmedAppAction(action, { signal, execute = executeComposioTool } = {}) {
  const out = await execute(action.slug, action.args, { signal });
  if (out?.error) throw new Error(String(out.error));
  if (out?.successful === false) throw new Error("Composio reported that the action did not succeed.");
  return out;
}

// Gmail no chat, pelo Composio. O modelo só chama as ferramentas declaradas aqui. Leituras rodam sozinhas;
// envio e rascunho ficam pendentes até a pessoa confirmar no chat.
import { t } from "../i18n/index.js";
import { getComposioApiKey } from "../config/apiKey.js";
import { getGmailChatEnabled } from "../config/composioPrefs.js";
import { executeComposioTool } from "./composio.js";

export const MAX_APP_TOOL_STEPS = 4;
const MAX_RESULT_CHARS = 8000;
const EMAIL_PATTERN = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const MESSAGE_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** Tells the model it can reach the mailbox; without it the model may answer that it has no access. */
export const GMAIL_SYSTEM_NOTE =
  "A pessoa conectou o Gmail dela ao chat. Você tem acesso à caixa de e-mail dela pelas ferramentas gmail_search_emails e gmail_read_email. " +
  "Quando ela pedir os e-mails, a caixa de entrada, os não lidos, um assunto, um remetente ou um e-mail específico, use essas ferramentas antes de responder. " +
  "Nunca diga que não tem acesso ao e-mail dela. Se a ferramenta devolver erro, explique o erro em português.";

const MESSAGE_PARAMETERS = {
  type: "OBJECT",
  properties: {
    to: { type: "STRING", description: "Endereço de e-mail do destinatário." },
    subject: { type: "STRING", description: "Assunto." },
    body: { type: "STRING", description: "Texto do e-mail, em texto simples." },
  },
  required: ["to", "subject", "body"],
};

/** Gemini-style declarations; the OpenRouter path converts them to JSON Schema. */
export const GMAIL_TOOLS = [
  {
    name: "gmail_search_emails",
    slug: "GMAIL_FETCH_EMAILS",
    writes: false,
    description:
      "Procura e-mails na caixa de entrada e nas demais pastas da pessoa, usando a sintaxe de busca do Gmail (ex.: from:ana newer_than:7d, is:unread, subject:reunião). Use sempre que ela falar de e-mails, minha caixa, meus e-mails, não lidos, mensagens de alguém ou pedir para ver, achar, listar ou resumir e-mails.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: { type: "STRING", description: "Busca no formato do Gmail." },
        max_results: { type: "INTEGER", description: "Quantos e-mails trazer, de 1 a 10. Padrão 5." },
      },
      required: ["query"],
    },
  },
  {
    name: "gmail_read_email",
    slug: "GMAIL_FETCH_MESSAGE_BY_MESSAGE_ID",
    writes: false,
    description: "Lê o conteúdo de um e-mail pelo id que a busca devolveu.",
    parameters: {
      type: "OBJECT",
      properties: { message_id: { type: "STRING", description: "Id do e-mail, vindo da busca." } },
      required: ["message_id"],
    },
  },
  {
    name: "gmail_create_draft",
    slug: "GMAIL_CREATE_EMAIL_DRAFT",
    writes: true,
    description:
      "Cria um rascunho no Gmail, sem enviar. A pessoa confirma no chat antes de o rascunho ser criado.",
    parameters: MESSAGE_PARAMETERS,
  },
  {
    name: "gmail_send_email",
    slug: "GMAIL_SEND_EMAIL",
    writes: true,
    description:
      "Envia um e-mail. Só é executado depois que a pessoa confirmar no chat. Não diga que enviou antes da confirmação.",
    parameters: MESSAGE_PARAMETERS,
  },
];

/** Declarations sent to the model (no Composio slugs, no write flags). */
export function gmailToolDeclarations() {
  return GMAIL_TOOLS.map(({ name, description, parameters }) => ({ name, description, parameters }));
}

/** Declarations for this request, or null when there is no Composio key or the person has not turned Gmail on. */
export function gmailChatTools() {
  if (!getComposioApiKey() || !getGmailChatEnabled()) return null;
  return gmailToolDeclarations();
}

const toolByName = (name) => GMAIL_TOOLS.find((tool) => tool.name === name) || null;

/** "read", "write", or null for a name the app does not offer. */
export function callKind(name) {
  const tool = toolByName(name);
  if (!tool) return null;
  return tool.writes ? "write" : "read";
}

function requiredText(value, max, label) {
  const clean = String(value ?? "").trim();
  if (!clean) throw new Error(`${label} is required`);
  if (clean.length > max) throw new Error(`${label} is too long`);
  return clean;
}

/** Validates the model's arguments and maps them to Composio's arguments. Throws with a short reason. */
export function prepareGmailCall(name, rawArgs) {
  const tool = toolByName(name);
  if (!tool) throw new Error(`Unknown tool: ${name}`);
  const input = rawArgs && typeof rawArgs === "object" ? rawArgs : {};

  if (name === "gmail_search_emails") {
    const max = Math.min(10, Math.max(1, Math.trunc(Number(input.max_results)) || 5));
    const query = requiredText(input.query, 500, "query");
    return { kind: "read", name, slug: tool.slug, args: { query, max_results: max } };
  }
  if (name === "gmail_read_email") {
    const id = requiredText(input.message_id, 64, "message_id");
    if (!MESSAGE_ID_PATTERN.test(id)) throw new Error("message_id is invalid");
    return { kind: "read", name, slug: tool.slug, args: { message_id: id } };
  }

  const to = requiredText(input.to, 254, "to");
  if (!EMAIL_PATTERN.test(to)) throw new Error("to is not an email address");
  const args = {
    recipient_email: to,
    subject: requiredText(input.subject, 300, "subject"),
    body: requiredText(input.body, 20000, "body"),
  };
  const summary = t(name === "gmail_send_email" ? "gmail.summarySend" : "gmail.summaryDraft", {
    to,
    subject: args.subject,
  });
  return { kind: "write", name, slug: tool.slug, args, summary };
}

/** A write waiting for the person's confirmation. Throws if the arguments are not valid. */
export function pendingGmailAction(call, id) {
  const prepared = prepareGmailCall(call.name, call.args);
  if (prepared.kind !== "write") throw new Error("not a write action");
  return { id, name: prepared.name, slug: prepared.slug, args: prepared.args, summary: prepared.summary, status: "pending" };
}

const SNIPPET_MAX = 200;

/** Keeps the fields a person needs from one e-mail: id, subject, sender, date and a short snippet. */
function compactMessage(message) {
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
    snippet: typeof snippet === "string" ? snippet.slice(0, SNIPPET_MAX) : undefined,
  };
  return Object.fromEntries(Object.entries(compact).filter(([, v]) => v !== undefined));
}

function limitJson(value) {
  const json = JSON.stringify(value ?? null) ?? "null";
  if (json.length <= MAX_RESULT_CHARS) return value ?? null;
  return { truncated: true, text: json.slice(0, MAX_RESULT_CHARS) };
}

/**
 * Keeps what goes back to the model small. A mailbox search returns a count and a compact list,
 * so the model can count and list e-mails without the full bodies cutting the JSON.
 */
export function limitResult(value) {
  if (value && typeof value === "object" && Array.isArray(value.messages)) {
    return limitJson({ ...value, count: value.messages.length, messages: value.messages.map(compactMessage) });
  }
  return limitJson(value);
}

/**
 * Decides what the chat does with the model's function calls:
 * "confirm" stops the loop with a pending write, "answer" runs the reads, "done" means no calls.
 */
export function nextGmailStep(modelParts = [], id = "app-action") {
  const calls = modelParts.filter((part) => part.functionCall).map((part) => part.functionCall);
  if (calls.length === 0) return { kind: "done" };
  const writeCall = calls.find((call) => callKind(call.name) === "write");
  if (writeCall) {
    try {
      return { kind: "confirm", pendingAction: pendingGmailAction(writeCall, id) };
    } catch {
      // Invalid write: the model gets an error below and can try again with valid data.
    }
  }
  return { kind: "answer", calls };
}

/** Runs one read-only call and returns the object sent back to the model. Never runs a write. */
export async function runGmailRead(call, { signal, execute = executeComposioTool } = {}) {
  let prepared;
  try {
    prepared = prepareGmailCall(call.name, call.args);
  } catch (error) {
    return { error: `Not run: ${error.message}` };
  }
  if (prepared.kind !== "read") {
    return { error: "Not run: this action needs the person's confirmation in the chat." };
  }
  try {
    const out = await execute(prepared.slug, prepared.args, { signal });
    if (out?.error) return { error: String(out.error) };
    return { result: limitResult(out?.data ?? null) };
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    return { error: error?.message || "Gmail call failed" };
  }
}

/** Runs a write the person has confirmed. Throws if Composio reports an error. */
export async function runConfirmedGmailAction(action, { signal, execute = executeComposioTool } = {}) {
  const out = await execute(action.slug, action.args, { signal });
  if (out?.error) throw new Error(String(out.error));
  if (out?.successful === false) throw new Error("Composio reported that the action did not succeed.");
  return out;
}

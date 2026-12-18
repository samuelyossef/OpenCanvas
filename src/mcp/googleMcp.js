
import { t } from "../i18n/index.js";



// 2. PROTOCOLO MCP (GOOGLE WORKSPACE + GEMINI DOCS) & AGENTES/SKILLS
// ============================================================================

/** Default content of the AGENTS.md file (global workspace rules in the AI Studio style) */
export const DEFAULT_AGENTS_MD = `# AGENTS.md — espaço.branco

## Identidade e Estilo Editorial
- Responda sempre em português do Brasil com clareza, elegância e precisão.
- Preserve o minimalismo: nunca adicione seções analíticas ou tabelas a textos literários/poéticos.
- Ao gerar documentos extensos, códigos estruturados ou relatórios, organize com títulos hierárquicos (\`##\` e \`###\`).

## Regras para Desenvolvimento e APIs Gemini
- Utilize exclusivamente o SDK oficial atual (\`@google/genai\` em JS/TS ou \`google-genai\` em Python). Nunca utilize bibliotecas legadas (\`@google/generative-ai\`).
- Priorize a família Gemini 4 (\`gemini-4-hydrogen\`, \`gemini-4-neon\`, \`gemini-4-carbon\`) e \`gemini-decision-1\` para roteamento sem custo de tokens de saída.

## Segurança e Governança de Agentes
- Ferramentas de leitura (Busca, Docs, Drive, Agenda) podem ser executadas autonomamente.
- Ferramentas de escrita externa (criar rascunho no Gmail, agendar evento na Agenda) exigem aprovação explícita do usuário (Human-in-the-Loop).`;

/** Catálogo de Skills modulares (SKILL.md) carregadas sob demanda (Progressive Disclosure) */
export const AGENT_SKILLS = [
  {
    id: "gemini_dev_expert",
    name: "Arquiteto Gemini API & SDK",
    slug: "gemini-api-dev",
    get description() {
      return t("mcp.desc.geminiDev");
    },
    enabledByDefault: true,
    skillMd: `---
name: gemini-api-dev
description: Especialista em Google AI Studio, SDK @google/genai, Interactions API, Decisions API e MCP.
---
# Instruções da Skill
1. Sempre que o pedido envolver modelos Gemini, SDKs, function calling, Live API ou agentes, consulte \`gemini_search_docs\` ou \`gemini_get_doc\` antes de responder.
2. Forneça exemplos completos e atualizados usando \`@google/genai\` (v3.2+) ou REST \`v1beta\`.
3. Evite APIs depreciadas como \`gemini-2.5-*\` ou \`@google/generative-ai\`.`,
  },
  {
    id: "research_agent",
    name: "Pesquisador Profundo (Deep Research)",
    slug: "deep-research",
    get description() {
      return t("mcp.desc.research");
    },
    enabledByDefault: true,
    skillMd: `---
name: deep-research
description: Pesquisa aprofundada com fontes verificadas e relatório estruturado. Use quando o usuário pedir pesquisa, comparação entre opções, análise de mercado ou tendências, ou um relatório com fontes.
---
# Instruções da Skill
1. Pergunta direta, de resposta curta, não precisa desta skill: responda sem pesquisa extensa.
2. Use \`google_search\` para fatos atualizados. Use \`url_context\` apenas para URLs que o usuário citou.
3. Cada afirmação factual leva a fonte no formato [n]. Cite só fontes que vieram da busca ou que você leu.
4. Estruture o relatório em: Resumo executivo (até 3 frases), Análise (tabela Markdown quando houver comparação), Pontos de atenção (o que é incerto ou contraditório) e Fontes (lista numerada).
5. Se não achar fonte confiável, diga isso em vez de inventar um dado ou uma fonte.`,
  },
  {
    id: "data_analyst",
    name: "Analista de Dados & Python Sandbox",
    slug: "data-analyst",
    get description() {
      return t("mcp.desc.data");
    },
    enabledByDefault: true,
    skillMd: `---
name: data-analyst
description: Análise quantitativa de planilhas CSV, TSV e payloads JSON usando Python Sandbox.
---
# Instruções da Skill
1. Utilize \`code_execution\` para validar somas, médias, tendências e anomalias nos dados anexados.
2. Apresente os resultados em tabelas limpas com métricas destacadas em **negrito**.`,
  },
  {
    id: "editorial_writer",
    name: "Editor Executivo & Canvas",
    slug: "editorial-canvas",
    get description() {
      return t("mcp.desc.writing");
    },
    enabledByDefault: true,
    skillMd: `---
name: editorial-canvas
description: Redação editorial de alta legibilidade pronta para edição colaborativa no Canvas.
---
# Instruções da Skill
1. Abra o documento com um título claro em \`# Título\`.
2. Mantenha parágrafos coesos, transições fluidas e vocabulário preciso.`,
  },
];

/** Catalog of available MCP servers (Google Workspace + Gemini Docs) */
export const GOOGLE_MCP_SERVERS = [
  {
    id: "geminiDocs",
    name: "Gemini Docs MCP",
    namespace: "mcp.google.ai.docs",
    requiresGoogleLogin: false,
    get description() {
      return t("mcp.desc.geminiDocs");
    },
    tools: ["gemini_search_docs", "gemini_get_doc"],
    writeTools: [],
  },
  {
    id: "drive",
    name: "Google Drive",
    namespace: "mcp.google.drive",
    requiresGoogleLogin: true,
    description: "Buscar e listar arquivos e pastas do Drive",
    tools: ["google_drive_search"],
    writeTools: [],
  },
  {
    id: "gmail",
    name: "Gmail",
    namespace: "mcp.google.gmail",
    requiresGoogleLogin: true,
    description: "Pesquisar mensagens, resumir threads e criar rascunhos",
    tools: ["gmail_list_messages", "gmail_create_draft"],
    writeTools: ["gmail_create_draft"],
  },
  {
    id: "calendar",
    name: "Google Agenda",
    namespace: "mcp.google.calendar",
    requiresGoogleLogin: true,
    get description() {
      return t("mcp.desc.calendar");
    },
    tools: ["calendar_list_events", "calendar_create_event"],
    writeTools: ["calendar_create_event"],
  },
  {
    id: "docs",
    name: "Google Docs",
    namespace: "mcp.google.docs",
    requiresGoogleLogin: true,
    description: "Ler documentos do Google Docs e enviar para o Canvas",
    tools: ["docs_read_document"],
    writeTools: [],
  },
  {
    id: "sheets",
    name: "Google Planilhas",
    namespace: "mcp.google.sheets",
    requiresGoogleLogin: true,
    description: "Consultar abas, intervalos e indicadores de planilhas",
    tools: ["sheets_read_range"],
    writeTools: [],
  },
];

/** Conjunto de ferramentas MCP classificadas como escrita externa (exigem aprovação Human-in-the-Loop) */
export const MCP_WRITE_TOOL_NAMES = new Set(["gmail_create_draft", "calendar_create_event"]);

/**
 * Sinais no pedido do usuário que indicam que ele precisa de cada servidor MCP.
 * Sem esses sinais, as ferramentas do servidor não entram no fluxo do chat.
 */
const GOOGLE_MCP_REQUEST_PATTERNS = {
  geminiDocs:
    /\b(mcp|ai studio|@google\/genai|google-genai|decisions api|interactions api|live api|function calling|gemini api|api (do |da )?gemini|documenta[cç][aã]o (do |da )?gemini)\b/i,
  drive: /\bgoogle drive\b|\b(do|no|meu) drive\b/i,
  gmail: /\b(gmail|e-?mails?|rascunhos?|caixa de entrada|inbox)\b/i,
  calendar: /\b(agenda|calend[aá]rio|calendar|reuni[aã]o|reuni[õo]es|compromissos?)\b/i,
  docs: /\b(google docs|google doc|documentos? do google)\b/i,
  sheets: /\b(planilhas?|google sheets|spreadsheets?)\b/i,
};

/** Indica se o texto do pedido precisa do servidor MCP informado */
export function isGoogleMcpRequested(srv, prompt = "") {
  const pattern = GOOGLE_MCP_REQUEST_PATTERNS[srv?.id];
  return Boolean(pattern && pattern.test(String(prompt || "")));
}

/**
 * Servidores MCP que devem entrar na chamada deste pedido: precisam estar
 * conectados (ativados e, nos servidores do Google Workspace, com conta vinculada)
 * e o pedido precisa de algo que eles façam.
 */
export function selectActiveGoogleMcpServers({ prompt = "", mcpEnabledApps = {}, mcpConfig = {} } = {}) {
  return GOOGLE_MCP_SERVERS.filter((srv) => {
    const connected = srv.requiresGoogleLogin
      ? Boolean(mcpConfig.googleAccount?.email && mcpEnabledApps[srv.id])
      : Boolean(mcpEnabledApps[srv.id]);
    return connected && isGoogleMcpRequested(srv, prompt);
  });
}

/** Function declarations (Function Calling) exposed to Gemini when each MCP server is active */
export const GOOGLE_MCP_FUNCTION_DECLARATIONS = {
  geminiDocs: [
    {
      name: "gemini_search_docs",
      description:
        "Searches topics, guides, models and references in the official Google AI Studio / Gemini API documentation (llms.txt).",
      parameters: {
        type: "OBJECT",
        properties: {
          query: {
            type: "STRING",
            description: "Termo ou conceito da API Gemini (ex: 'decisions api', 'choosing a model', 'live api', 'agents').",
          },
        },
        required: ["query"],
      },
    },
    {
      name: "gemini_get_doc",
      description:
        "Gets the full Markdown content of one page of the official Google AI Studio documentation.",
      parameters: {
        type: "OBJECT",
        properties: {
          slug: {
            type: "STRING",
            description: "Documentation path (e.g. 'choosing-a-model', 'decisions-api', 'coding-agents', 'function-calling').",
          },
        },
        required: ["slug"],
      },
    },
  ],
  drive: [
    {
      name: "google_drive_search",
      description:
        "Searches the user's files and folders in Google Drive by name, type or keyword.",
      parameters: {
        type: "OBJECT",
        properties: {
          query: {
            type: "STRING",
            description: "Termo de busca ou tipo de arquivo no Google Drive.",
          },
        },
        required: ["query"],
      },
    },
  ],
  gmail: [
    {
      name: "gmail_list_messages",
      description:
        "Lists and searches recent emails in the user's Gmail inbox.",
      parameters: {
        type: "OBJECT",
        properties: {
          query: {
            type: "STRING",
            description: "Gmail search filter (e.g. sender, subject, unread).",
          },
        },
        required: ["query"],
      },
    },
    {
      name: "gmail_create_draft",
      description:
        "Creates an email draft in Gmail, ready for review and sending.",
      parameters: {
        type: "OBJECT",
        properties: {
          to: { type: "STRING", description: "Recipient's email address." },
          subject: { type: "STRING", description: "Assunto do e-mail." },
          body: { type: "STRING", description: "Corpo completo da mensagem." },
        },
        required: ["to", "subject", "body"],
      },
    },
  ],
  calendar: [
    {
      name: "calendar_list_events",
      description:
        "Checks the user's upcoming events and meetings in Google Calendar.",
      parameters: {
        type: "OBJECT",
        properties: {
          dateRange: {
            type: "STRING",
            description: "Requested period (e.g. today, this week, next 7 days).",
          },
        },
        required: ["dateRange"],
      },
    },
    {
      name: "calendar_create_event",
      description: "Schedules a new appointment or meeting in Google Calendar.",
      parameters: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING", description: "Event title." },
          dateTime: { type: "STRING", description: "Start date and time in ISO 8601 (e.g. 2026-01-31T15:00:00)." },
          durationMinutes: { type: "NUMBER", description: "Duration in minutes." },
        },
        required: ["title", "dateTime"],
      },
    },
  ],
  docs: [
    {
      name: "docs_read_document",
      description:
        "Reads the structured content of a Google Docs document by title or ID.",
      parameters: {
        type: "OBJECT",
        properties: {
          titleOrId: {
            type: "STRING",
            description: "Title or ID of the Google Doc.",
          },
        },
        required: ["titleOrId"],
      },
    },
  ],
  sheets: [
    {
      name: "sheets_read_range",
      description:
        "Reads data and metrics from a Google Sheets spreadsheet by name or range.",
      parameters: {
        type: "OBJECT",
        properties: {
          spreadsheetName: {
            type: "STRING",
            description: "Nome da planilha do Google Sheets.",
          },
          range: {
            type: "STRING",
            description: "Intervalo opcional (ex: A1:E20).",
          },
        },
        required: ["spreadsheetName"],
      },
    },
  ],
};

/** Summary index of the official Google AI Studio documentation for quick answers from the geminiDocs MCP */
export const GEMINI_DOCS_INDEX = [
  {
    slug: "choosing-a-model",
    title: "Choosing a model — Gemini 4 & Specialized Models",
    summary:
      "Use gemini-4-hydrogen para velocidade e tarefas cotidianas; gemini-4-neon para engenharia, multimodalidade e escrita complexa; gemini-4-carbon para raciocínio profundo e contexto de 1M tokens. Ajuste thinkingLevel (LOW, MEDIUM, HIGH, XHIGH) e pareie modelos em fluxos multi-etapas.",
  },
  {
    slug: "decisions-api",
    title: "Decisions API — gemini-decision-1",
    summary:
      "Endpoint POST /v1beta/decisions com model='gemini-decision-1'. Avalia perguntas tipadas em paralelo (noul para sim/não, choice para seleção única, score para escala ordenada) retornando probabilidades calibradas e confidence com 0 tokens de saída.",
  },
  {
    slug: "coding-agents",
    title: "Coding agent setup & developer resources",
    summary:
      "Configure o servidor MCP geminiDocs (https://gemini-docs-mcp.googleapis.com/mcp), estruture regras globais em AGENTS.md e habilidades modulares em .agents/skills/<skill>/SKILL.md com carregamento progressivo.",
  },
  {
    slug: "aistudio-agents",
    title: "Agents in Google AI Studio",
    summary:
      "Agentes combinam modelos de raciocínio, ferramentas MCP, memória e supervisão humana (Human-in-the-Loop). Exiba passos intermediários (thought e tool_call), permita interrupção e exija aprovação para ações de escrita externa.",
  },
  {
    slug: "nano-banana",
    title: "Nano Banana 3 — Image Generation & Editing",
    summary:
      "Modelos gemini-nano-banana-3 (transparência alpha, camadas e 8K), gemini-3.1-flash-image e gemini-3.1-flash-lite-image com responseModalities: ['TEXT', 'IMAGE'].",
  },
  {
    slug: "text-to-speech",
    title: "Text-to-Speech — gemini-3.8-flash-tts",
    summary:
      "Síntese de fala natural com gemini-3.8-flash-tts e gemini-3.8-flash-lite-tts retornando áudio PCM16 mono convertível para WAV.",
  },
];

/**
 * Executa chamadas de ferramentas MCP (Gemini Docs MCP + Google Workspace MCP)
 * utilizando o token OAuth da Conta Google conectada ou consulta à documentação oficial.
 */
export async function executeGoogleMcpToolCall(fnCall, mcpConfig = {}) {
  const name = fnCall?.name || "";
  const args = fnCall?.args || {};
  const token = mcpConfig?.googleAccount?.accessToken || mcpConfig?.accessToken || "";
  const hasRealOAuthToken = Boolean(token && !token.startsWith("demo_oauth_"));

  if (name === "gemini_search_docs") {
    const q = String(args.query || "").toLowerCase();
    const matches = GEMINI_DOCS_INDEX.filter(
      (doc) =>
        doc.slug.includes(q) ||
        doc.title.toLowerCase().includes(q) ||
        doc.summary.toLowerCase().includes(q) ||
        q.split(/\s+/).some((w) => w.length > 3 && doc.summary.toLowerCase().includes(w))
    );
    return {
      app: "Gemini Docs MCP",
      source: "https://aistudio.google.com/llms.txt",
      results: matches.length > 0 ? matches : GEMINI_DOCS_INDEX.slice(0, 3),
    };
  }

  if (name === "gemini_get_doc") {
    const slug = String(args.slug || "").replace(/^\/+|\/+$/g, "");
    const found = GEMINI_DOCS_INDEX.find((d) => d.slug === slug);
    try {
      const mdRes = await fetch(`https://aistudio.google.com/docs/${slug}.md`);
      if (mdRes.ok) {
        const mdText = await mdRes.text();
        return {
          app: "Gemini Docs MCP",
          url: `https://aistudio.google.com/docs/${slug}`,
          markdown: mdText.slice(0, 12000),
        };
      }
    } catch {
      // Fallback to the embedded local index in case CORS blocks the direct fetch
    }
    return {
      app: "Gemini Docs MCP",
      url: `https://aistudio.google.com/docs/${slug}`,
      document: found || {
        slug,
        title: `Documentação AI Studio (${slug})`,
        summary:
          "Utilize o SDK @google/genai (v3.2+) com endpoint v1beta, modelos Gemini 4 e controle de thinkingLevel.",
      },
    };
  }

  if (mcpConfig?.customEndpoint) {
    try {
      const rpcRes = await fetch(mcpConfig.customEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: Date.now(),
          method: "tools/call",
          params: { name, arguments: args },
        }),
      });
      if (rpcRes.ok) {
        const rpcJson = await rpcRes.json();
        return { app: "Google MCP Gateway", status: "ok", data: rpcJson.result || rpcJson };
      }
    } catch {
      // Fallback to direct APIs or the connected account context
    }
  }

  if (!hasRealOAuthToken) {
    return {
      app: "Google Workspace MCP",
      status: "not_connected",
      message:
        t("mcp.result.demo"),
    };
  }

  const gfetch = async (url, init = {}) => {
    const res = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      const hint =
        res.status === 401 || res.status === 403
          ? t("mcp.result.reconnect")
          : "";
      throw new Error(`Google API ${res.status}.${hint} ${detail.slice(0, 300)}`);
    }
    return res;
  };
  const gjson = async (url, init) => (await gfetch(url, init)).json();
  const listFiles = async (term, mimeType) => {
    const safe = String(term || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const q = encodeURIComponent(
      `name contains '${safe}' and trashed = false${mimeType ? ` and mimeType = '${mimeType}'` : ""}`
    );
    const json = await gjson(
      `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=8&fields=files(id,name,mimeType,modifiedTime,webViewLink)`
    );
    return json.files || [];
  };
  // Accepts the file ID or its name.
  const resolveFileId = async (titleOrId, mimeType) => {
    const value = String(titleOrId || "").trim();
    if (/^[\w-]{25,}$/.test(value)) return value;
    const [file] = await listFiles(value, mimeType);
    if (!file) throw new Error(`Arquivo "${value}" não encontrado no Drive.`);
    return file.id;
  };

  try {
    if (name === "google_drive_search") {
      return { app: "Google Drive", files: await listFiles(args.query) };
    }

    if (name === "gmail_list_messages") {
      const base = "https://gmail.googleapis.com/gmail/v1/users/me/messages";
      const list = await gjson(`${base}?q=${encodeURIComponent(args.query || "")}&maxResults=5`);
      const messages = await Promise.all(
        (list.messages || []).map(async ({ id }) => {
          const m = await gjson(
            `${base}/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`
          );
          const headers = Object.fromEntries((m.payload?.headers || []).map((h) => [h.name, h.value]));
          return { id, from: headers.From, subject: headers.Subject, date: headers.Date, snippet: m.snippet };
        })
      );
      return { app: "Gmail", messages };
    }

    if (name === "gmail_create_draft") {
      const oneLine = (v) => String(v || "").replace(/[\r\n]+/g, " ").trim();
      const base64 = (v) => btoa(String.fromCharCode(...new TextEncoder().encode(v)));
      const subject = oneLine(args.subject);
      const mime = [
        `To: ${oneLine(args.to)}`,
        `Subject: =?UTF-8?B?${base64(subject)}?=`,
        "MIME-Version: 1.0",
        "Content-Type: text/plain; charset=UTF-8",
        "Content-Transfer-Encoding: base64",
        "",
        base64(String(args.body || "")),
      ].join("\r\n");
      const raw = base64(mime).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      const draft = await gjson("https://gmail.googleapis.com/gmail/v1/users/me/drafts", {
        method: "POST",
        body: JSON.stringify({ message: { raw } }),
      });
      return { app: "Gmail", status: "draft_created", draftId: draft.id, to: args.to, subject };
    }

    const calendarUrl = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

    if (name === "calendar_list_events") {
      const now = encodeURIComponent(new Date().toISOString());
      const json = await gjson(`${calendarUrl}?timeMin=${now}&maxResults=15&singleEvents=true&orderBy=startTime`);
      return { app: "Google Agenda", events: json.items || [] };
    }

    if (name === "calendar_create_event") {
      // Without an explicit time zone, the date is read in the browser's local time.
      const start = new Date(args.dateTime);
      if (Number.isNaN(start.getTime())) {
        throw new Error(`Data inválida: "${args.dateTime}". Use o formato ISO 8601.`);
      }
      const end = new Date(start.getTime() + (Number(args.durationMinutes) || 30) * 60000);
      const event = await gjson(calendarUrl, {
        method: "POST",
        body: JSON.stringify({
          summary: args.title,
          start: { dateTime: start.toISOString() },
          end: { dateTime: end.toISOString() },
        }),
      });
      return { app: "Google Agenda", status: "event_created", eventId: event.id, link: event.htmlLink };
    }

    if (name === "docs_read_document") {
      const id = await resolveFileId(args.titleOrId, "application/vnd.google-apps.document");
      const res = await gfetch(`https://www.googleapis.com/drive/v3/files/${id}/export?mimeType=text/plain`);
      return { app: "Google Docs", id, text: (await res.text()).slice(0, 12000) };
    }

    if (name === "sheets_read_range") {
      const id = await resolveFileId(args.spreadsheetName, "application/vnd.google-apps.spreadsheet");
      const range = encodeURIComponent(args.range || "A1:Z200");
      const json = await gjson(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${range}`);
      return { app: "Google Planilhas", id, range: json.range, values: json.values || [] };
    }

    return { app: "Google Workspace MCP", status: "error", error: `Ferramenta desconhecida: ${name}` };
  } catch (err) {
    return { app: "Google Workspace MCP", status: "error", error: err?.message || "Falha na chamada MCP" };
  }
}

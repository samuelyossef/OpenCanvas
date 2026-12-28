import { t } from "../i18n/index.js";

/** Default content of the AGENTS.md file (global workspace rules in the AI Studio style) */
export const DEFAULT_AGENTS_MD = `# AGENTS.md — espaço.branco

## Identidade e Estilo Editorial
- Responda no idioma da mensagem do usuário (digitada ou falada), com clareza, elegância e precisão.
- Preserve o minimalismo: nunca adicione seções analíticas ou tabelas a textos literários/poéticos.
- Ao gerar documentos extensos, códigos estruturados ou relatórios, organize com títulos hierárquicos (\`##\` e \`###\`).

## Regras para Desenvolvimento e APIs Gemini
- Utilize exclusivamente o SDK oficial atual (\`@google/genai\` em JS/TS ou \`google-genai\` em Python). Nunca utilize bibliotecas legadas (\`@google/generative-ai\`).
- Priorize a família Gemini 4 (\`gemini-4-hydrogen\`, \`gemini-4-neon\`, \`gemini-4-carbon\`) e \`gemini-decision-1\` para roteamento sem custo de tokens de saída.

## Segurança e Governança de Agentes
- Buscas e leituras podem ser executadas autonomamente.
- Ações que escrevem fora do app exigem aprovação explícita do usuário (Human-in-the-Loop).`;

/** Catálogo de Skills modulares (SKILL.md) carregadas sob demanda (Progressive Disclosure) */
export const AGENT_SKILLS = [
  {
    id: "gemini_dev_expert",
    name: "Arquiteto Gemini API & SDK",
    slug: "gemini-api-dev",
    get description() {
      return t("agents.desc.geminiDev");
    },
    enabledByDefault: true,
    skillMd: `---
name: gemini-api-dev
description: Especialista em Google AI Studio, SDK @google/genai, Interactions API e Decisions API.
---
# Instruções da Skill
1. Sempre que o pedido envolver modelos Gemini, SDKs, function calling, Live API ou agentes, responda com base na documentação oficial atual.
2. Forneça exemplos completos e atualizados usando \`@google/genai\` (v3.2+) ou REST \`v1beta\`.
3. Evite APIs depreciadas como \`gemini-2.5-*\` ou \`@google/generative-ai\`.`,
  },
  {
    id: "research_agent",
    name: "Pesquisador Profundo (Deep Research)",
    slug: "deep-research",
    get description() {
      return t("agents.desc.research");
    },
    enabledByDefault: true,
    skillMd: `---
name: deep-research
description: Pesquisa aprofundada com fontes verificadas e relatório estruturado. Use quando o usuário pedir pesquisa, comparação entre opções, análise de mercado ou tendências, ou um relatório com fontes.
---
# Instruções da Skill
1. Pergunta direta, de resposta curta, não precisa desta skill: responda sem pesquisa extensa.
2. Use a busca na web disponível nesta conversa (\`google_search\`, quando estiver ativa) para fatos atualizados. Use \`url_context\` apenas para URLs que o usuário citou.
3. Cada afirmação factual leva a fonte no formato [n]. Cite só fontes que vieram da busca ou que você leu.
4. Estruture o relatório em: Resumo executivo (até 3 frases), Análise (tabela Markdown quando houver comparação), Pontos de atenção (o que é incerto ou contraditório) e Fontes (lista numerada).
5. Se não achar fonte confiável, diga isso em vez de inventar um dado ou uma fonte.`,
  },
  {
    id: "data_analyst",
    name: "Analista de Dados & Python Sandbox",
    slug: "data-analyst",
    get description() {
      return t("agents.desc.data");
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
      return t("agents.desc.writing");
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

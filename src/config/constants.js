
import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  Archive,
  ArchiveRestore,
  ArrowUp,
  ArrowUpDown,
  ArrowDown,
  BookOpen,
  Bot,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Globe,
  History,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Mail,
  Maximize2,
  MessageSquare,
  Mic,
  PenLine,
  Plug,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Sheet,
  ShieldAlert,
  Sparkles,
  Square,
  Table2,
  Telescope,
  Trash2,
  Volume2,
  VolumeX,
  Wand2,
  X,
  Bell,
  CheckCircle2,
  AlertTriangle,
  Info,
  CheckCheck,
} from "lucide-react";



// 1. CONSTANTES, MODELOS E REGRAS EDITORIAIS
// ============================================================================

/** Chave da API Gemini injetada pelo ambiente de execução */

/** Chaves de persistência local no navegador */
export const STORAGE_KEYS = {
  chats: "espaco_branco_chats_v2",
  mcpApps: "espaco_branco_google_mcp_v1",
  mcpConfig: "espaco_branco_google_mcp_cfg_v1",
  soundEnabled: "espaco_branco_sound_v1",
  agentsMd: "espaco_branco_agents_md_v1",
  skillsConfig: "espaco_branco_skills_cfg_v1",
};

/** Física padrão de mola para transições fluidas */
export const SPRING = { type: "spring", stiffness: 440, damping: 34 };

/** Sugestões dinâmicas exibidas no placeholder do AI Composer */
export const PROMPTS = [
  "Escreva um ensaio curto sobre minimalismo digital…",
  "Resuma um artigo a partir de um link ou PDF…",
  "Gere uma fotografia editorial minimalista…",
  "Planeje a arquitetura de uma aplicação web…",
];

/** Regras editoriais por categoria de conteúdo no estilo Gemini */
export const GEMINI_CONTENT_RULES = `Você é um assistente editorial inteligente, claro e adaptável em português do Brasil. Identifique automaticamente a categoria do pedido do usuário e siga rigorosamente a regra correspondente:

1. CONVERSA CASUAL E PERGUNTAS DIRETAS (cumprimentos, dúvidas rápidas, checagem de fatos simples):
- Responda de forma natural, calorosa, direta e concisa (1 a 3 parágrafos curtos).
- Não crie títulos desnecessários, tabelas ou listas longas para perguntas simples.

2. CONTEÚDO CRIATIVO E LITERÁRIO (poemas, poesias, sonetos, contos, crônicas, histórias, letras de música, cartas pessoais, monólogos):
- Entregue exclusivamente a obra literária pura, com ritmo, sensibilidade e estética cuidada (título opcional com # Título).
- Proibido incluir fichas técnicas, tabelas, análises métricas, explicações sobre a estrutura ou comentários antes/depois do texto.

3. EXPLICAÇÕES CONCEITUAIS E EDUCACIONAIS ("o que é", "como funciona", "explique"):
- Comece com uma definição clara e direta logo na primeira frase.
- Use subtítulos leves (## / ###), termos-chave em **negrito** e um exemplo prático objetivo.

4. COMPARAÇÕES E TOMADA DE DECISÃO ("qual escolher", "diferença entre", "vs"):
- Apresente uma tabela comparativa limpa em Markdown seguida de uma recomendação prática por cenário.

5. TUTORIAIS, PASSO A PASSO E PLANEJAMENTO ("como fazer", "roteiro", "plano"):
- Estruture em etapas numeradas com verbos de ação em **negrito** e dicas em blocos de citação (>).

6. PROGRAMAÇÃO, CÓDIGO E ARQUITETURA TÉCNICA:
- Entregue o código funcional com a linguagem identificada e uma explicação breve e objetiva.

7. SÍNTESE, RESUMO E ANÁLISE DE DOCUMENTOS / DADOS:
- Abra com um resumo executivo curto e organize os principais achados e métricas em **negrito**.

8. COMUNICAÇÃO PROFISSIONAL E REDAÇÃO CORPORATIVA:
- Adote tom polido, escaneável e finalize com uma chamada para ação clara.

9. TABELAS E GRÁFICOS NO CHAT:
- Quando o usuário pedir tabela, comparação com números, ranking ou gráfico, responda com tabela Markdown (linha de cabeçalho e linha separadora, com células curtas e sem quebras de linha).
- Para gráfico, use um bloco de código cercado com a linguagem "chart" contendo apenas JSON válido, sem comentários e sem vírgula sobrando: {"type":"bar"|"line"|"area"|"pie"|"table","title":"título curto","xKey":"nome da coluna de categorias","series":["coluna numérica"],"data":[{"nomeDaColuna":"rótulo","valor":123}]}. Valores numéricos vão sem aspas e sem separador de milhar. Use no máximo 40 registros.
- Nunca inclua HTML bruto, scripts ou imagens em Markdown na resposta.
- Quando o usuário anexar dados tabulares (CSV, TSV, JSON, XML ou planilha), trate-os como tabela e inclua também um bloco chart com JSON válido, usando as colunas exatamente como aparecem no arquivo: {"type":"bar","title":"Título do Gráfico","xKey":"categoria","series":["valor1","valor2"],"data":[{"categoria":"A","valor1":10,"valor2":20}]}. Escolha "pie" para partes de um total e "line" ou "area" para séries no tempo.
- Quando o usuário pedir gráficos ou visualizações de dados, também inclua o bloco chart, mesmo sem anexo.`;

/** Opções de seleção de modelo de texto no chat (alinhado a Choosing a Model) */
export const CHAT_MODELS = [
  {
    id: "Auto",
    name: "Auto",
    apiModel: "gemini-4-hydrogen",
    fallbackApiModel: "gemini-3-flash-preview",
    note: "Roteia modelo e raciocínio pela complexidade",
  },
  {
    id: "Flash",
    name: "Flash · Hydrogen",
    apiModel: "gemini-4-hydrogen",
    fallbackApiModel: "gemini-3-flash-preview",
    note: "Velocidade e inteligência para o dia a dia",
  },
  {
    id: "Pro",
    name: "Pro · Neon",
    apiModel: "gemini-4-neon",
    fallbackApiModel: "gemini-3-flash-preview",
    note: "Engenharia, escrita complexa e multimodalidade",
  },
  {
    id: "Deep",
    name: "Deep · Carbon",
    apiModel: "gemini-4-carbon",
    fallbackApiModel: "gemini-3-flash-preview",
    note: "Raciocínio máximo e contexto longo (1M)",
  },
  {
    id: "Lite",
    name: "Lite · Flash-Lite",
    apiModel: "gemini-3.5-flash-lite",
    fallbackApiModel: "gemini-3-flash-preview",
    note: "Respostas instantâneas e baixo custo",
  },
];

/** Modelos dedicados para geração e edição de imagens (família Nano Banana) */
export const NANO_BANANA_MODELS = [
  {
    id: "gemini-nano-banana-3",
    fallbackId: "gemini-3.1-flash-image",
    name: "Nano Banana 3",
    note: "Transparência alpha, camadas e até 8K",
  },
  {
    id: "gemini-3.1-flash-image",
    fallbackId: "gemini-3.1-flash-image",
    name: "Nano Banana 2.1",
    note: "Alta fidelidade, texto legível e edição",
  },
  {
    id: "gemini-3.1-flash-lite-image",
    fallbackId: "gemini-3.1-flash-image",
    name: "Nano Banana 2 Lite",
    note: "Geração rápida e ilustrações leves",
  },
];

/** Frases simuladas para fallback do ditado por voz */
export const DICTATION = [
  "Escreva um pequeno ensaio sobre a estética do espaço em branco.",
  "Gere uma fotografia minimalista de uma mesa de madeira clara ao sol.",
  "Quais são as novidades mais importantes sobre inteligência artificial hoje?",
];

/** Ações rápidas estruturadas disponíveis na barra do Canvas */
export const CANVAS_QUICK_ACTIONS = [
  {
    id: "grammar",
    label: "Revisar gramática e fluidez",
    instruction:
      "Revise ortografia, gramática, pontuação e fluidez editorial mantendo o estilo original do autor.",
  },
  {
    id: "executive",
    label: "Tom executivo e claro",
    instruction:
      "Reescreva o documento com tom executivo, direto, objetivo e altamente profissional.",
  },
  {
    id: "bullets",
    label: "Resumir em tópicos",
    instruction:
      "Sintetize os pontos principais do documento em uma estrutura clara de tópicos organizados.",
  },
  {
    id: "expand",
    label: "Aprofundar e expandir",
    instruction:
      "Expanda os argumentos, adicione exemplos práticos e aprofunde o conteúdo mantendo a coerência.",
  },
  {
    id: "en",
    label: "Traduzir para Inglês",
    instruction:
      "Traduza tanto o título quanto todo o conteúdo do documento para inglês natural e elegante.",
  },
];


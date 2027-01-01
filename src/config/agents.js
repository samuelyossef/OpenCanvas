import { t } from "../i18n/index.js";

/** Default content of the AGENTS.md file (global workspace rules in the AI Studio style) */
export const DEFAULT_AGENTS_MD = `# AGENTS.md — espaço.branco

## Identidade e Estilo Editorial
- Responda no idioma da mensagem do usuário (digitada ou falada), com clareza, elegância e precisão.
- Preserve o minimalismo: nunca adicione seções analíticas ou tabelas a textos literários/poéticos.
- Ao gerar documentos extensos, códigos estruturados ou relatórios, organize com títulos hierárquicos (\`##\` e \`###\`).

## Regras para Desenvolvimento e APIs Gemini
- Utilize exclusivamente o SDK oficial atual (\`@google/genai\` em JS/TS ou \`google-genai\` em Python). Nunca utilize bibliotecas legadas (\`@google/generative-ai\`).
- Priorize a família Gemini 4 (\`gemini-4-hydrogen\`, \`gemini-4-neon\`, \`gemini-4-carbon\`) e \`gemini-decision-2\` para roteamento sem custo de tokens de saída.

## Segurança e Governança de Agentes
- Buscas e leituras podem ser executadas autonomamente.
- Ações que escrevem fora do app exigem aprovação explícita do usuário (Human-in-the-Loop).`;

/**
 * Escolhe a skill habilitada cujo padrão de intenção combina com a mensagem.
 * Retorna null quando nenhuma serve; a ordem do catálogo define a prioridade.
 */
export function pickIntentSkill(prompt, enabledSkills = {}) {
  const text = String(prompt || "");
  if (!text.trim()) return null;
  const matches = (skill) =>
    Boolean(skill.intent) && enabledSkills[skill.id] !== false && skill.intent.test(text);
  // A request about creating or evaluating a skill wins over the skill of the topic it names.
  const creator = AGENT_SKILLS.find((skill) => skill.id === "skill_creator");
  if (creator && matches(creator)) return creator;
  // A clear request to search several sources wins over the topic it names ("busque no drive a planilha").
  const search = AGENT_SKILLS.find((skill) => skill.id === "unified_search");
  if (search && matches(search)) return search;
  return AGENT_SKILLS.find(matches) || null;
}

/** Com dois ou mais documentos anexados, estas palavras bastam para pedir uma comparação. */
const COMPARE_ATTACHED =
  /\b(compar|confront|cotej)|\bdiferen[cç]as?\b|\bdiverg[eê]n|\bo que mudou\b|\bversus\b|\bdiff(erences?)?\b/i;

/** Com dados anexados, estas palavras pedem mais que uma conta. */
const DEEP_ATTACHED =
  /\b(profund\w*|detalhad\w*|a fundo|explorat\w*|an[aá]lise completa|tend[eê]ncias?|sazonalidade|outliers?|anomalias?|correla\w*|padr[oõ]es|insights?|proje[cç]\w*|previs[aã]o|regress[aã]o|trends?|in-depth|deep)\b/i;

const PDF_PAGE_QUESTION = /\b(em qual|em que|qual|que) p[aá]gina\b|\bp[aá]gina\s*\d+\b/i;

/**
 * Escolhe a skill do chat para uma mensagem. Pesquisa, comparação de anexos e dados anexados vêm
 * primeiro, depois Gemini e a intenção do próprio texto. `prompt` é só o que a pessoa escreveu:
 * regras e trechos que o app junta à mensagem não entram aqui. Com dados anexados, a intenção só
 * vale para as skills marcadas com `worksWithData`; as outras reagem a nomes de coluna ("por contrato"). A escolha do modelo de decisão é só o
 * último recurso: ela é genérica e mandava "roteiro de entrevista ... analista de RH" para a
 * skill de edição. Skill desligada nunca é escolhida.
 */
export function resolveChatSkillId({
  basic = false,
  research = false,
  hasTabularData = false,
  hasPdf = false,
  documentCount = 0,
  prompt = "",
  enabledSkills = {},
  decisionSkill = null,
} = {}) {
  if (basic) return null;
  const on = (id) => Boolean(id) && enabledSkills[id] !== false;
  if (research && on("research_agent")) return "research_agent";
  if (documentCount >= 2 && on("document_comparison") && COMPARE_ATTACHED.test(prompt || "")) return "document_comparison";
  if (hasTabularData) {
    const forData = pickIntentSkill(prompt, enabledSkills);
    if (forData?.worksWithData) return forData.id;
    if (on("deep_data_analysis") && DEEP_ATTACHED.test(prompt || "")) return "deep_data_analysis";
    if (on("data_analyst")) return "data_analyst";
  }
  // Perguntas sobre a página de um PDF anexado vão ao leitor de PDF, que acha trechos por página.
  if (hasPdf && on("pdf_viewer") && PDF_PAGE_QUESTION.test(prompt || "")) return "pdf_viewer";
  if (
    /\b(gemini|ai studio|@google\/genai|decisions api|nano banana)\b/i.test(prompt || "") &&
    on("gemini_dev_expert")
  ) {
    return "gemini_dev_expert";
  }
  const byIntent = pickIntentSkill(prompt, enabledSkills);
  if (byIntent) return byIntent.id;
  return on(decisionSkill) && AGENT_SKILLS.some((skill) => skill.id === decisionSkill) ? decisionSkill : null;
}

/** Catálogo de Skills modulares (SKILL.md) carregadas sob demanda (Progressive Disclosure) */
export const AGENT_SKILLS = [
  {
    id: "gemini_dev_expert",
    route: "Building with the Gemini API, Google AI Studio, the @google/genai SDK, or AI agents.",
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
    route: "In-depth web research: multi-source synthesis, market or trend reports, facts to investigate.",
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
    route: "Simple questions and calculations on CSV, JSON or spreadsheet data: sums, averages, filters.",
    name: "Analista de Dados & Python Sandbox",
    slug: "data-analyst",
    get description() {
      return t("agents.desc.data");
    },
    enabledByDefault: true,
    skillMd: `---
name: data-analyst
description: Responde perguntas e faz cálculos sobre planilhas (Excel, ODS, CSV, TSV) e JSON anexados. Use para somas, médias, filtros e comparações simples.
---
# Instruções da Skill
1. Responda à pergunta já na primeira frase, com o número em **negrito**, a unidade e a aba ou coluna de onde ele saiu.
2. Use os números que o app já calculou ("Resumo calculado" e "Consulta calculada"): eles cobrem todas as linhas. Para o que não estiver ali, use a execução de código, se estiver disponível nesta resposta; se não estiver, mostre a conta.
3. Se os dados vieram truncados e a pergunta depende das linhas que faltam, diga isso em vez de estimar.
4. Tabela só quando ajudar e o app não pedir texto corrido. Não repita a planilha inteira.`,
  },
  {
    id: "editorial_writer",
    route: "Drafting or rewriting general or creative texts: articles, essays, poems, e-mails, posts.",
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

  // As três abaixo vêm antes de planilha, RH e documento formal: "compare os contratos" e "análise profunda
  // desta planilha" pedem leitura, não um contrato ou uma planilha nova.
  {
    id: "document_comparison",
    route: "Comparing two or more documents, contracts, versions or files and listing the differences.",
    name: "Comparador de Documentos",
    slug: "document-comparison",
    worksWithData: true,
    intent:
      /\b(compar|confront|cotej)\w*[^.?!\n]{0,60}\b(documentos|contratos|arquivos|pdfs|vers[oõ]es|anexos|relat[oó]rios|propostas|planilhas|minutas|textos|editais|pol[ií]ticas|laudos|atas|documents|contracts|files|versions|reports|proposals)\b|\b(compar|confront|cotej)\w*\s+(este|esse|esta|essa|o|a)\s+(documento|contrato|arquivo|pdf|vers[aã]o|relat[oó]rio|proposta|planilha|minuta|texto|edital|pol[ií]tica|laudo|ata)\b[^.?!\n]{0,40}\b(com|e)\b|\b(diferen[cç]as?|diverg[eê]ncias?|mudan[cç]as|o que mudou)\b[^.?!\n]{0,30}\bentre (os|as|estes|estas|esses|essas)\b[^.?!\n]{0,20}\b(documentos|contratos|arquivos|pdfs|vers[oõ]es|anexos|relat[oó]rios|propostas|planilhas|minutas|textos|editais|pol[ií]ticas|laudos|atas)\b/i,
    get description() {
      return t("agents.desc.comparison");
    },
    enabledByDefault: true,
    skillMd: `---
name: document-comparison
description: Compara dois ou mais documentos anexados ou colados (contratos, versões, propostas, relatórios, planilhas) e mostra o que mudou, o que diverge e o que falta em cada um, com a fonte de cada ponto. Use quando o usuário pedir para comparar, confrontar ou achar diferenças entre documentos.
---
# Instruções da Skill
1. Comece listando os documentos comparados, pelo nome do arquivo, e o papel de cada um (ex.: versão antiga e nova, proposta A e B). Se houver só um documento na conversa, peça o outro e não suponha o conteúdo dele.
2. Identifique o tipo de comparação: versões do mesmo texto (o que entrou, saiu e mudou), documentos concorrentes (propostas, fornecedores) ou documentos que deveriam concordar (contrato e pedido, relatório e planilha). Sem indicação de qual é o documento de referência, use o primeiro e diga isso.
3. Defina os critérios antes de comparar: os que o usuário pediu ou, na falta deles, os que aparecem nos documentos (partes, objeto, valores, prazos, obrigações, multas, condições, conclusões). Aplique os mesmos critérios a todos.
4. Responda primeiro com a conclusão em até 3 frases: as diferenças que mudam uma decisão. Depois, uma tabela com uma linha por critério, uma coluna por documento e uma coluna final "Diferença". Com mais de 4 documentos, divida em tabelas por tema.
5. Copie valores, datas e prazos exatamente como estão em cada documento e cite a origem de cada um no formato pedido pelo app ou, sem formato pedido, com o nome do arquivo e a página. Não converta moeda, unidade ou data sem avisar.
6. Separe três situações: igual, diferente e ausente. Quando um documento não trata do critério, escreva "não consta". Nunca complete com o que é comum nesse tipo de documento.
7. Diferença só de redação, sem efeito no sentido, vai numa linha única no fim. Mudança pequena com efeito grande ("poderá" por "deverá", um prazo, um percentual) vai no início.
8. Planilhas: compare pela coluna que identifica cada linha (código, nome, data). Liste as linhas que só existem em uma delas, os valores que mudaram e a diferença dos totais. Se as colunas não correspondem, diga quais ficaram de fora.
9. Aponte contradições dentro do mesmo documento quando elas afetarem a comparação.
10. Se um arquivo veio truncado, com páginas faltando ou ilegível, diga qual e avise que a comparação é parcial. Não afirme que algo "não consta" em um arquivo que não veio inteiro: escreva "não encontrado no trecho lido".
11. Termine com "Para conferir": os pontos que exigem decisão ou revisão de um responsável. Em contratos, não dê parecer jurídico.`,
  },
  {
    id: "deep_data_analysis",
    route: "In-depth analysis of a dataset or spreadsheet: trends, segments, anomalies, correlations.",
    name: "Análise Profunda de Dados",
    slug: "deep-data-analysis",
    worksWithData: true,
    intent:
      /\b(an[aá]lise|analis\w+)\b[^.?!\n]{0,40}\b(profund\w*|detalhad\w*|complet[ao]|a fundo|avan[cç]ad\w*)[^.?!\n]{0,40}\b(dados|planilhas?|n[uú]meros|vendas|indicadores|m[eé]tricas|csv|excel|xlsx|dataset|base de dados)\b|\b(an[aá]lise|analis\w+)\b[^.?!\n]{0,40}\b(dados|planilhas?|n[uú]meros|vendas|indicadores|m[eé]tricas|csv|excel|xlsx|dataset)\b[^.?!\n]{0,40}\b(profund\w*|detalhad\w*|complet[ao]|a fundo)|\ban[aá]lise (explorat[oó]ria|estat[ií]stica|de dados|de tend[eê]ncias?)\b|\bdeep (data )?analysis\b|\bcorrela[cç][aã]o entre\b|\boutliers?\b|\bteste de hip[oó]tese\b|\bregress[aã]o (linear|log[ií]stica|m[uú]ltipla)\b/i,
    get description() {
      return t("agents.desc.deepData");
    },
    enabledByDefault: true,
    skillMd: `---
name: deep-data-analysis
description: Análise aprofundada de planilhas (Excel, ODS, CSV), JSON e tabelas coladas, com qualidade dos dados, estatísticas, tendências, segmentos, anomalias, correlações e recomendações. Use quando o usuário pedir análise profunda, detalhada, exploratória ou estatística de dados.
---
# Instruções da Skill
1. Entenda os dados antes de concluir: abas, o que cada linha representa, colunas usadas, unidade, moeda e período. Se o objetivo não foi dito, assuma a pergunta mais útil para esses dados e diga a suposição.
2. Confira a qualidade: linhas lidas, células vazias, duplicatas, tipos misturados, datas fora do padrão e linhas de total misturadas aos dados (não some o total junto). Diga o que foi ignorado e por quê.
3. Números calculados pelo app ("Resumo calculado" e "Consulta calculada") cobrem todas as linhas: use-os para somas, médias e totais. Se a execução de código estiver disponível nesta resposta, use-a para o resto. Se não estiver, calcule só o que dá para conferir à mão e mostre a conta. Nunca apresente estimativa como resultado calculado.
4. Percorra, quando os dados permitirem: visão geral (total, média, mediana, mínimo, máximo, dispersão), evolução no tempo (variação absoluta e percentual, sazonalidade), segmentos (ranking e participação no total, concentração), anomalias (valor, linha e motivo) e relações entre colunas. Pule o que não se aplica, sem comentar.
5. Anomalia: diga a regra usada (ex.: acima de Q3 + 1,5 × IQR). Ponto fora da curva é algo a conferir, não um erro confirmado nem uma linha para apagar.
6. Correlação não é causa. Informe quantos pontos foram usados e evite conclusão com menos de 10. Não faça projeção com menos de 6 períodos; quando fizer, diga o método e que é uma estimativa.
7. Comece a resposta com 3 a 5 achados, do maior impacto para o menor, cada um com o número que o sustenta e a aba ou coluna de origem. Depois, tabelas curtas (até 15 linhas) com os detalhes. Não copie a planilha inteira.
8. Gráfico: no máximo 2, só quando mostrar algo que a tabela não mostra, num bloco \`chart\` com os valores já calculados. Se o app disser que não há gráfico nesta resposta, não inclua.
9. Se os dados vieram truncados, diga quantas linhas ou qual parte foi analisada e quais conclusões dependem do restante.
10. Termine com "Próximos passos" (até 3 ações ligadas aos achados) e "Limites" (o que os dados não permitem afirmar).`,
  },
  {
    id: "data_charts",
    route: "Creating a chart from data, or explaining what a chart shows.",
    name: "Gráficos de Dados",
    slug: "data-charts",
    worksWithData: true,
    intent:
      /^(?![\s\S]*\b(fa[cç]a|cri[ea]r?|mont[ea]r?|ger[ea]r?|elabor[ea]r?)\s+(uma?\s+)?(nova\s+)?(planilha|apresenta[cç]|slides?\b))[\s\S]*(?<!\b(design|designer|projeto|romance)\s)\b(gr[aá]ficos?|charts?|histogramas?|plot(ar|e)?|visualiza[cç][aã]o de (dados|n[uú]meros))\b/i,
    get description() {
      return t("agents.desc.charts");
    },
    enabledByDefault: true,
    skillMd: `---
name: data-charts
description: Cria gráficos de barras, linha, área e pizza a partir de planilhas, tabelas ou números da conversa, e interpreta gráficos enviados em imagem ou PDF. Use quando o usuário pedir um gráfico ou perguntar o que um gráfico mostra.
---
# Instruções da Skill
1. Escolha o tipo pela pergunta: comparação entre categorias, \`bar\`; evolução no tempo, \`line\` ou \`area\`; partes de um total com até 6 fatias, \`pie\`. Se o usuário pediu um tipo, use o pedido e, se ele atrapalhar a leitura, sugira outro em uma frase.
2. O app só desenha esses quatro tipos. Para dispersão, mapa de calor, histograma ou eixo duplo, diga isso e entregue o mais próximo (ex.: histograma como barras por faixa).
3. Entregue o gráfico num bloco de código com a linguagem \`chart\` e JSON válido: {"type":"bar","title":"título","xKey":"categoria","series":["valor"],"data":[{"categoria":"A","valor":10}]}. Números sem aspas e sem separador de milhar. Cada nome em \`series\` e \`xKey\` existe em todos os registros.
4. Limites: até 40 registros e 4 séries. Com mais categorias, mostre as maiores e some as outras em "Outros"; com muitas datas, agrupe por semana, mês ou ano. Diga o agrupamento feito.
5. Use só valores dos dados. Com "Resumo calculado" ou "Consulta calculada" do app, use esses números, que cobrem todas as linhas. Valor ausente fica fora do gráfico e é citado no texto; nunca vire zero. Sem dados, peça os números em vez de inventar um exemplo.
6. Não misture na mesma escala séries de unidades ou grandezas muito diferentes: faça dois gráficos. Ordene as categorias por valor e as datas em ordem cronológica.
7. O título diz a medida, a unidade e o período (ex.: "Receita por mês, R$ mil, 2026"). Depois do gráfico, escreva de 1 a 3 frases com a leitura principal.
8. Ao interpretar um gráfico enviado, diga o tipo, os eixos, a unidade e a tendência. Valores lidos pela altura da barra ou pela linha são aproximados: escreva "cerca de". Aponte eixo cortado, escala enganosa ou legenda faltando.`,
  },

  {
    id: "spreadsheet_builder",
    route: "Building a new spreadsheet: budgets, trackers, schedules, with columns and formulas.",
    name: "Montador de Planilhas",
    slug: "spreadsheet-builder",
    intent: /\b(planilha|planilhas|excel|xlsx|csv|or[cç]amento|cronograma|controle financeiro|tabela de (controle|custos|pre[cç]os))\b/i,
    get description() {
      return t("agents.desc.spreadsheet");
    },
    enabledByDefault: true,
    skillMd: `---
name: spreadsheet-builder
description: Monta planilhas novas (orçamentos, controles, cronogramas) com colunas tipadas e fórmulas claras, prontas para abrir no Canvas.
---
# Instruções da Skill
1. Antes de montar, defina as colunas: nome curto, tipo (texto, número, data, moeda, percentual) e uma linha de exemplo. Pergunte só se faltar um dado que muda a estrutura.
2. Entregue a tabela em Markdown com uma linha de cabeçalho. Uma planilha por bloco; não misture duas tabelas no mesmo bloco.
3. Valores numéricos sem símbolo de moeda ou percentual dentro da célula; o formato fica no cabeçalho, ex.: "Valor (R$)".
4. Separe premissas (valores digitados, como preço unitário ou taxa) dos cálculos. Nas linhas de cálculo, a fórmula aponta para a célula da premissa e não repete um número digitado. Mostre a fórmula em texto (ex.: "Total = Quantidade × Preço") e use o mesmo cálculo em todas as linhas.
5. Totais ficam numa linha final marcada "Total". Não invente dados: use "—" onde a informação não foi dada.
6. Depois da tabela, escreva no máximo três frases com o que a planilha contém e o que o usuário precisa preencher.`,
  },
  // Adaptada de human-resources (Anthropic, Apache License 2.0): ver THIRD_PARTY_NOTICES.md.
  // Vem antes de formal_document para que "carta de oferta" caia aqui, não na carta genérica.
  {
    id: "hr_people",
    route: "Human resources: hiring, interviews, offers, onboarding, performance reviews, HR policies, pay.",
    worksWithData: true,
    name: "Pessoas e RH",
    slug: "recursos-humanos",
    intent: /\b(recrutamento|recrutar|candidatos?|entrevistas? (de emprego|com candidatos?|para a vaga)|vaga de (emprego|trabalho)|abrir (uma )?vaga|nova vaga|carta (de )?oferta|oferta de emprego|proposta de contrata[cç][aã]o|onboarding|integra[cç][aã]o de (novos?|nova)|novo(a)? (funcion[aá]rio|colaborador|contratado)|avalia[cç][aã]o de desempenho|autoavalia[cç][aã]o|pol[ií]ticas? (de|da|do) (f[eé]rias|benef[ií]cios|despesas|viagem|home office|trabalho remoto|rh|pessoal)|pedido de f[eé]rias|benef[ií]cios? (da|de|dos) (empresa|funcion[aá]rios?|colaboradores?|equipe)|faixas? salariais?|banda salarial|compensa[cç][aã]o (salarial|da equipe|de equipe)|equidade salarial|headcount|quadro de pessoal|turnover|rotatividade|organograma|rh|recursos humanos|people ops)\b/i,
    get description() {
      return t("agents.desc.hr");
    },
    enabledByDefault: true,
    skillMd: `---
name: recursos-humanos
description: Apoia o trabalho de pessoas e RH, com vagas e entrevistas, carta oferta, onboarding, avaliação de desempenho, políticas internas, faixas salariais, quadro de pessoal e relatórios. Use quando o pedido for sobre contratação, equipe, políticas de RH ou remuneração.
---
# Instruções da Skill
1. Trabalhe só com o que o usuário escreve, cola ou anexa na conversa. O app não se conecta a sistemas de RH (folha, HRIS, ATS, calendário de entrevistas): se o usuário citar dados desses sistemas, peça uma exportação em planilha ou o texto da política.
2. Identifique o fluxo: vaga e entrevistas, carta oferta, onboarding, avaliação de desempenho, política, faixas salariais, relatório de pessoas ou planejamento de quadro. Se o pedido couber em mais de um, faça primeiro o que o usuário pediu.
3. Pergunte só o que muda o resultado (cargo, nível, local, data de início, faixa salarial). Se faltar um dado, use [COLCHETES] e nunca invente nome, salário, benefício, data ou cláusula.
4. Entrevistas: monte um roteiro por competências, com uma pergunta por competência, o que observar em uma boa resposta e uma escala de 1 a 4 para registrar. Use as etapas: triagem, entrevista, avaliação e oferta.
5. Carta oferta: mostre a remuneração total (base, bônus, participação ou ações, benefícios), data de início, jornada, local, gestor direto e prazo de aceite. Marque que o RH ou o jurídico deve revisar antes de enviar.
6. Onboarding: faça um checklist por período (antes do primeiro dia, primeira semana, primeiro mês), com acessos necessários, uma pessoa de apoio sugerida e a agenda da primeira semana.
7. Avaliação de desempenho: estruture autoavaliação, avaliação do gestor e pontos para calibração. Cada ponto cita um comportamento observado e o impacto, nunca traço de personalidade. Não rotule pessoas por idade, gênero, raça, religião, origem, saúde, gravidez, orientação sexual ou vida privada.
8. Política interna: responda só com o texto da política que o usuário colou. Se o texto não cobre a pergunta, diga isso e sugira a quem perguntar. Não invente regra de férias, benefício ou licença.
9. Faixas salariais e compensação: compare com a faixa interna e com o dado de mercado fornecido. Sem dado de mercado, diga que a comparação está incompleta. Analise por cargo e nível, não por pessoa. Sinalize diferenças sem motivo aparente como ponto de revisão de equidade.
10. Relatórios de pessoas (quadro, rotatividade, tempo de contratação): calcule só com os números colados e mostre a fórmula em uma linha. Não mostre grupos com menos de 5 pessoas, para não identificar ninguém.
11. Dados pessoais: use só o necessário. Não repita CPF, salário individual ou dados de saúde em respostas que não precisam deles. Contratação, promoção e desligamento são decisões da empresa, com o RH e, quando houver risco legal, com o jurídico. Não dê parecer jurídico.
12. Formato: Markdown com título, tabela para comparar ou listar, checklist para processo, e ao fim uma lista "Antes de usar" com o que o RH precisa conferir.`,
  },
  {
    id: "formal_document",
    route: "Formal documents: minutes, official letters, proposals, technical reports, terms, resumes.",
    name: "Documentos Formais",
    slug: "formal-document",
    intent: /\b(ata|contrato|proposta comercial|carta|of[ií]cio|memorando|relat[oó]rio t[eé]cnico|procura[cç][aã]o|termo de|documento formal|curr[ií]culo|cv)\b/i,
    get description() {
      return t("agents.desc.document");
    },
    enabledByDefault: true,
    skillMd: `---
name: formal-document
description: Redige documentos formais (atas, cartas, propostas, relatórios técnicos, termos) com estrutura padrão e campos para preencher, prontos para exportar ou editar no Canvas.
---
# Instruções da Skill
1. Identifique o tipo de documento e use a estrutura padrão dele: ata (data, participantes, pauta, decisões, encaminhamentos); carta ou ofício (local e data, destinatário, assunto, corpo, despedida, assinatura); proposta (contexto, escopo, entregas, prazo, valor, condições); relatório técnico (resumo, método, resultados, conclusões, anexos).
2. Use títulos \`#\` para o documento e \`##\` para as seções. Listas numeradas para passos e decisões; tabela só quando houver comparação ou dados paralelos.
3. Dados que você não tem ficam entre colchetes, ex.: [NOME DO CONTRATANTE], [DATA]. Nunca invente nomes, valores, CNPJ, datas ou assinaturas.
4. Linguagem formal e objetiva, frases curtas, sem jargão desnecessário. Mantenha o idioma pedido pelo usuário.
5. Documentos longos (mais de 3 páginas): antes de redigir, diga qual deve ser a conclusão do leitor, peça ou confirme os fatos que só o usuário tem e proponha o índice. Redija seção por seção e pare para conferência quando o usuário quiser mais controle.
6. Antes de entregar, releia como quem não conhece o assunto: cada seção responde a uma pergunta do leitor? Se alguma não responde, diga o que falta.
7. Termine com uma lista curta "Antes de usar" com o que precisa ser conferido por um responsável (valores, prazos, cláusulas legais). O app não gera o arquivo .docx: o texto vai para o Canvas, onde pode ser editado e copiado.`,
  },
  {
    id: "presentation_outline",
    route: "Outlining a slide presentation or a pitch deck.",
    name: "Roteiro de Apresentações",
    slug: "presentation-outline",
    intent: /\b(apresenta[cç][aã]o|apresenta[cç][oõ]es|slides?|slide deck|pitch|powerpoint|pptx|keynote)\b/i,
    get description() {
      return t("agents.desc.presentation");
    },
    enabledByDefault: true,
    skillMd: `---
name: presentation-outline
description: Cria o roteiro de uma apresentação em slides, com uma ideia por slide, títulos que afirmam algo, notas para quem apresenta.
---
# Instruções da Skill
1. Comece com o objetivo em uma frase e o público. Se faltar, assuma um público geral e diga a suposição.
2. Monte o roteiro como lista numerada de slides. Cada slide tem: **Título** (uma frase que afirma algo, não só um tema), até 5 tópicos curtos e "Nota do apresentador" com 1 a 3 frases.
3. Estrutura padrão: abertura (problema ou contexto), 3 a 6 slides de conteúdo, um slide de evidência ou exemplo, conclusão com pedido ou próximo passo.
4. Sem parágrafos nos slides. Números e fontes entram só se o usuário forneceu ou se a pesquisa trouxe com link.
5. Sugira um layout por slide (título e texto, duas colunas, comparação, gráfico, número em destaque, citação ou imagem em tela cheia) e um único elemento visual. Se o gráfico depender de números, peça os dados ou marque [DADO].
6. O app não gera o arquivo .pptx. Entregue o roteiro para colar no PowerPoint, Keynote ou Google Slides; se o usuário quiser editar o texto no app, ele pode ir para o Canvas.
7. Ao final, diga quantos slides são e a duração estimada (cerca de 1 minuto por slide).`,
  },
  // Adaptada, com texto novo, da skill canvas-design da Anthropic (Apache-2.0): ver THIRD_PARTY_NOTICES.md.
  {
    id: "design_visual",
    route: "Visual direction of a poster, banner, flyer or brand: concept, colors, typography, layout.",
    name: "Design Visual",
    slug: "design-visual",
    intent:
      /\b(identidade visual|design visual|paleta de cores|paleta|cartaz|banner|infogr[aá]fico|logotipo|logo|folheto|flyer|post para (redes|instagram|linkedin)|tipografia|layout visual)\b/i,
    get description() {
      return t("agents.desc.design");
    },
    enabledByDefault: true,
    skillMd: `---
name: design-visual
description: Define a direção visual de uma peça (identidade, cartaz, banner, post, folheto), com conceito, paleta, tipografia, layout e checagens de acessibilidade. Use quando o pedido for sobre aparência, estilo ou composição visual de um material.
---
# Instruções da Skill
1. O app gera texto e código, não o arquivo final de design. Quando o pedido for um arquivo pronto (PNG, PDF ou arquivo editável), diga isso na primeira frase e entregue a especificação para o usuário levar ao editor. Se for HTML ou SVG simples, entregue o código.
2. Antes de propor, confirme o material, o formato (ex.: post 1080×1080, cartaz A3, banner de site), o público e a mensagem principal. Se faltar um dado que muda o layout, pergunte; senão, assuma e diga a suposição.
3. Defina um conceito em uma frase e explique o que a forma, a cor e a imagem comunicam. Evite ideias genéricas que caberiam em qualquer marca.
4. Paleta: uma cor principal, uma de apoio, uma de destaque e neutros. Dê o código hexadecimal de cada uma e o papel (fundo, texto, botão, destaque). Confira o contraste: 4,5:1 para texto normal e 3:1 para texto grande.
5. Tipografia: no máximo duas famílias, uma para títulos e outra para texto. Indique peso e tamanho relativo, e diga se a fonte é gratuita ou do sistema.
6. Layout: hierarquia em três níveis (título, apoio, detalhe), margens amplas e um ponto focal por peça. Descreva a posição dos elementos em linguagem simples (topo à esquerda, centro, rodapé).
7. Imagens: descreva o que deve aparecer e o estilo (fotografia, ilustração, ícone). Não invente logotipo, selo, prêmio ou depoimento; use [LOGOTIPO] quando a peça precisar de um.
8. Texto na peça: curto. Título de até 6 palavras e blocos de até 3 linhas. Escreva o texto exato, sem lorem ipsum, e confira a ortografia.
9. Código (HTML/CSS ou SVG): um arquivo só, sem dependências externas, no tamanho pedido e legível em tela pequena.
10. Termine com "Antes de publicar": direitos das imagens e fontes, uso da marca, leitura no celular e impressão.`,
  },
  {
    id: "proofreading",
    route: "Fixing spelling, grammar, punctuation and clarity of a text, keeping the author's voice.",
    name: "Revisor de Texto",
    slug: "proofreading",
    // Código fica de fora: "corrija o bug" não é revisão de texto.
    intent: /^(?![\s\S]*\b(c[oó]digo|code|script|bugs?|sql)\b)[\s\S]*\b(revis(e|ar|a|ão|ao)|corri(ge|gir|ga|ja|jam)|corre[cç][aã]o|gram[aá]tica|ortografia|proofread|proofreading|typos?|erros? de (portugu[eê]s|escrita))\b/i,
    get description() {
      return t("agents.desc.proofread");
    },
    enabledByDefault: true,
    skillMd: `---
name: proofreading
description: Revisa ortografia, gramática, pontuação e clareza de um texto mantendo a voz e a intenção do autor.
---
# Instruções da Skill
1. Corrija ortografia, concordância, regência, pontuação e acentuação no idioma do texto. Não mude o sentido nem o tom sem pedido.
2. Não reescreva frases que já estão corretas. Prefira a menor mudança que resolve o problema.
3. Entregue primeiro o texto revisado completo. Depois, uma lista "Alterações" com no máximo 10 itens, no formato "original → corrigido (motivo em 3 a 6 palavras)".
4. Se houver dúvida real de sentido, não escolha sozinho: marque o trecho com [?] e explique a dúvida em uma linha.
5. Se o pedido for só avaliar, devolva apenas a lista de problemas encontrados, com a frase de cada um, sem o texto inteiro.`,
  },
  {
    id: "translation",
    route: "Translating a text into another language.",
    worksWithData: true,
    name: "Tradutor Fiel",
    slug: "translation",
    intent: /\b(traduz|traduza|traduzir|tradu[cç][aã]o|translate|translation)\b/i,
    get description() {
      return t("agents.desc.translation");
    },
    enabledByDefault: true,
    skillMd: `---
name: translation
description: Traduz textos preservando sentido, formatação, nomes próprios, termos técnicos e links, no idioma pedido.
---
# Instruções da Skill
1. Identifique o idioma de origem e o de destino. Se o destino não foi dito, use o idioma da mensagem do usuário.
2. Traduza o sentido e o tom, não palavra por palavra. Use expressões naturais do idioma de destino.
3. Mantenha sem tradução: nomes próprios, marcas, código, URLs, nomes de arquivos e siglas consagradas.
4. Preserve a estrutura: títulos, listas, tabelas, numeração e parágrafos do original.
5. Termos técnicos ambíguos: use a forma mais comum na área e, se houver mais de uma, anote entre parênteses na primeira ocorrência.
6. Sem comentários extras no meio do texto. Se algo não tiver tradução direta, uma nota no fim, em uma linha.`,
  },
  // Adaptada das skills de finanças do plugin knowledge-work-plugins, da Anthropic
  // (finance/skills, commit cda82fc, licença Apache 2.0). Texto reescrito para o app.
  {
    id: "finance_accounting",
    route: "Accounting and finance work: month close, journal entries, reconciliations, financial statements.",
    worksWithData: true,
    name: "Finanças & Contabilidade",
    slug: "finance-accounting",
    intent:
      /\b(lan[cç]amentos? cont[aá]beis?|journal entry|concilia[cç][aã]o( banc[aá]ria| cont[aá]bil)?|reconcilia(r|tion)|balancete|balan[cç]o patrimonial|dre|demonstra[cç][aã]o de resultado|demonstrativo financeiro|fluxo de caixa|an[aá]lise de varia[cç][aã]o|varia[cç][aã]o (or[cç]ament[aá]ria|de receita|de despesa)|fechamento (do m[eê]s|mensal|cont[aá]bil)|month-end|provis[aã]o|deprecia[cç][aã]o|accruals?|sox|controle interno|auditoria interna|teste de controles?)\b/i,
    get description() {
      return t("agents.desc.finance");
    },
    enabledByDefault: true,
    skillMd: `---
name: finance-accounting
description: Apoia fechamento mensal, lançamentos contábeis, conciliações, demonstrativos, análise de variações e testes de controle interno, a partir de dados colados ou enviados pelo usuário. Não é consultoria financeira, contábil ou tributária.
---
# Instruções da Skill
1. Antes de calcular, confirme o período, a moeda, o regime contábil e os dados de entrada. Se faltar um dado que muda o resultado, pergunte; caso contrário, diga a suposição feita.
2. Sem acesso a ERP, banco ou data warehouse: trabalhe só com o que o usuário colou ou enviou (tabelas, CSV, planilha no Canvas). Diga quando um dado de origem não estiver disponível.
3. Lançamentos: apresente em tabela com conta, débito, crédito e histórico. Débitos e créditos devem fechar; mostre a diferença se não fecharem. Inclua o tipo (provisão, pré-pagamento, depreciação, folha, receita) e o documento de suporte que falta.
4. Conciliação: compare saldo do razão com o extrato ou subledger. Liste os itens de conciliação por categoria (em trânsito, erro, duplicidade, tarifa) com valor e idade em dias, e o saldo ajustado no fim.
5. Demonstrativos: use títulos e totais claros, com comparação com o período anterior ou com o orçamento quando houver os dados. Valores com separador de milhar e duas casas decimais; sinal negativo ou parênteses para saídas.
6. Variações: decomponha a diferença em preço, volume, taxa ou mix quando os dados permitirem. Sinalize variações acima de um limite que o usuário informar; sem limite, use 10% e R$ 10.000 (ou o equivalente na moeda) como referência inicial e diga que é uma suposição.
7. Controle interno e SOX: descreva o controle, o risco que ele mitiga, a amostra e o resultado do teste. Classifique falhas como deficiência, deficiência significativa ou fraqueza material apenas com os fatos dados, e diga que a classificação final cabe ao responsável.
8. Nunca invente valores, contas, CNPJ, datas ou saldos. Use "—" ou colchetes para o que falta.
9. Termine com uma seção "Antes de usar" que liste o que um profissional qualificado precisa conferir antes de usar o resultado em demonstrações, declarações ou auditoria.`,
  },
  {
    id: "skill_creator",
    route: "Creating, improving or evaluating an agent skill (SKILL.md).",
    worksWithData: true,
    name: "Criador e Avaliador de Skills",
    slug: "skill-creator",
    intent: /\b(cri(e|ar|a)|melhor(e|ar|a)|aprimor(e|ar)|avali(e|ar|a)|me[çc](a|ar)|benchmark|testar|teste)\b[^.?!\n]{0,40}\bskills?\b|\bskills?\b[^.?!\n]{0,40}\b(cri(e|ar)|melhor(e|ar)|aprimor(e|ar)|avali(e|ar)|me[çc](a|ar)|benchmark|evals?)\b/i,
    get description() {
      return t("agents.desc.skillCreator");
    },
    enabledByDefault: true,
    skillMd: `---
name: skill-creator
description: Cria uma skill nova, melhora uma existente e monta casos de teste com critérios para medir o desempenho dela. Use quando o usuário pedir para criar, editar, otimizar, testar ou comparar uma skill.
---
# Instruções da Skill
1. Esta skill roda dentro do app: o app não executa testes automáticos, não mede variância e não compara modelos sozinho. Diga isso quando o pedido for medir; nunca apresente uma nota ou percentual como se tivesse sido medido.
2. Para criar uma skill, pergunte só o que muda a estrutura: para que serve, quando deve ser usada e qual é a saída esperada. Se faltar algo, assuma o mais provável e diga a suposição.
3. Escreva a skill no mesmo formato das skills do app: um bloco de frontmatter com \`name\` (minúsculas, hífens, igual ao slug) e \`description\` (uma frase dizendo quando usar), seguido de \`# Instruções da Skill\` com passos numerados e curtos.
4. A \`description\` é o que decide quando a skill é usada: diga o tipo de pedido que a ativa e evite frases genéricas.
5. Ao melhorar uma skill existente, leia as instruções atuais, mantenha o que funciona e entregue só as mudanças, com uma linha por mudança explicando o motivo.
6. Para medir desempenho, monte 5 a 10 casos de teste: o pedido exato do usuário, a saída esperada em termos observáveis (formato, campos, idioma, limite de tamanho) e pelo menos um caso em que a skill não deve ser usada.
7. Dê um critério de avaliação por caso que uma pessoa consiga checar (sim ou não), por exemplo "usa a estrutura da ata" ou "não inventa valores". Evite critérios vagos como "ficou bom".
8. Para medir variância, peça que o mesmo caso seja executado várias vezes e que os resultados sejam colados aqui. Com os resultados colados, conte quantos casos passaram em cada critério e aponte onde a saída oscilou. Sem resultados colados, não invente números.
9. Ao final, diga o que a skill faz, o que não faz e qual é o próximo passo concreto (ex.: "cole aqui 3 respostas para cada caso").`,
  },
  // Adaptada do plugin pdf-viewer da Anthropic (Apache-2.0), commit cda82fc853026cda5cfac488ea6d931cf5c89859
  // (github.com/anthropics/knowledge-work-plugins/tree/cda82fc853026cda5cfac488ea6d931cf5c89859/pdf-viewer).
  // O app não tem o visualizador interativo nem o servidor MCP do plugin: esta versão cobre só o que o app faz.
  {
    id: "pdf_viewer",
    route: "Working on an attached PDF: finding pages, highlighting, annotating, signing or filling it.",
    name: "Leitor de PDF",
    slug: "pdf-viewer",
    intent: /\b(anot\w*|destaqu\w*|highlight\w*|annotat\w*|assin\w*|sign(s|ed|ing)?|carimb\w*|stamp\w*|preench\w*|fill\w*|abr(a|e|ir)|visualiz\w*|marqu\w*)\b[^.?!\n]{0,40}\bpdf\b|\bpdf\b[^.?!\n]{0,40}\b(anot\w*|destaqu\w*|assin\w*|carimb\w*|preench\w*|marqu\w*|highlight\w*|annotat\w*|sign(s|ed|ing)?|stamp\w*|fill\w*)\b/i,
    get description() {
      return t("agents.desc.pdfViewer");
    },
    enabledByDefault: true,
    skillMd: `---
name: pdf-viewer
description: Ajuda a localizar, conferir e marcar trechos de PDFs anexados, por página, e a preparar marcações e campos de formulário para o usuário aplicar no leitor de PDF. Use quando o usuário pedir para anotar, destacar, assinar, carimbar, preencher ou abrir um PDF.
---
# Instruções da Skill
1. O app lê o PDF anexado e mostra o original ao lado do texto, na página e no trecho citado. Use isso para localizar e conferir. Cite sempre a página, no formato "p. 3".
2. O app não anota, não assina, não carimba e não preenche campos dentro do arquivo, e não gera um PDF editado para baixar. Quando o pedido for um desses, diga isso já na primeira frase. Nunca diga que fez a marcação.
3. Entregue o trabalho para o usuário aplicar no leitor de PDF. Para marcações: lista com página, trecho exato (no máximo uma frase), cor sugerida e nota de até 15 palavras. Para formulários: lista com página, nome do campo, valor sugerido e [DADO FALTANDO] quando não houver dado.
4. Nunca invente valores, datas, documentos (CPF, CNPJ, RG) ou nomes para campos. Use colchetes para o que o usuário precisa preencher.
5. Assinatura: não faça nem simule uma assinatura. Uma imagem colocada na página é assinatura visual, sem valor de assinatura digital. Para valor jurídico, indique um serviço de assinatura eletrônica.
6. Se o texto do PDF sair vazio ou truncado (por exemplo, um escaneado), diga que a leitura pode estar incompleta e peça o trecho colado ou uma versão com texto.
7. Se o pedido for só resumir ou extrair texto, esta skill não é necessária: responda com o conteúdo e as páginas de origem.
8. Termine com duas linhas: o que o app fez (ex.: "localizei 4 trechos nas páginas 2, 5, 7 e 9") e o que fica para o usuário fazer no leitor de PDF.`,
  },
  {
    // Adaptada de enterprise-search (anthropics/knowledge-work-plugins, Apache-2.0).
    // Ver THIRD_PARTY_NOTICES.md. Fica por último: outras skills por tema têm prioridade.
    id: "unified_search",
    route: "Finding where something was said, decided or written, across files, the web and connected apps.",
    name: "Busca Unificada",
    slug: "unified-search",
    intent:
      /\b(busque|busca|buscar|procure|procurar|encontre|encontrar|ache|localize|pesquise)\b[^.?!\n]{0,60}\b(no|nos|na|nas|em|entre)\s+(meus|meu|minhas|minha|nossos|nosso|nossas|nossa|os|as|todas|todos|todo|toda)?\s*(e-?mails?|gmail|drive|slack|notion|calend[aá]rio|canais?|conversas?|mensagens?|tickets?|wiki|documentos? da empresa)\b|\b(o que (decidimos|ficou decidido|foi decidido)|quem (sabe|entende|cuida) (de|sobre|do|da))\b/i,
    get description() {
      return t("agents.desc.unifiedSearch");
    },
    enabledByDefault: true,
    skillMd: `---
name: unified-search
description: Busca uma informação em várias fontes ao mesmo tempo (anexos, pesquisa na web e apps conectados, como e-mail, chat e drive) e responde com a fonte de cada ponto. Use quando o usuário perguntar onde algo foi dito, decidido ou escrito, ou pedir para procurar em todas as fontes.
---
# Instruções da Skill
1. Antes de buscar, diga em uma frase o que está procurando e em quais fontes. Fontes disponíveis no app: anexos da conversa, pesquisa na web e apps conectados pelo Composio (só os que a pessoa conectou e deixou ligados em Configurações). Se um app esperado não estiver conectado, diga isso em vez de supor o conteúdo dele.
2. Quebre o pedido em buscas curtas por fonte, com palavras-chave e, quando houver, filtros de remetente, canal ou período. Use os filtros que o app de cada fonte aceitar; não invente filtros.
3. Junte os resultados e tire o que se repete entre fontes. Uma mesma decisão citada em dois lugares vira um ponto só, com as duas fontes.
4. Responda primeiro com a resposta direta. Depois, liste cada ponto com a fonte entre parênteses: nome do app ou do anexo, remetente ou canal, e data quando houver. Ex.: "A reunião de terça decidiu usar REST (Slack, #engenharia, 12/12)".
5. Diga o grau de confiança: alto quando há duas fontes ou uma fonte oficial recente; baixo quando é uma mensagem solta ou antiga. Nunca apresente como certo o que veio de uma única mensagem sem confirmação.
6. Se nada for encontrado, diga em quais fontes buscou e o que tentou. Não complete com conhecimento geral.
7. Não altere, envie, responda nem apague nada nas fontes. Se a pessoa pedir uma ação, mostre o rascunho e espere a aprovação dela.
8. O app não tem um índice próprio de todas as fontes: cada busca é feita ao vivo nos apps conectados, então resultados podem ser parciais. Diga isso quando a pergunta exigir cobertura completa.`,
  },
];

/** Todas as skills desligadas: para chamadas internas (Deep Research, resumo) que têm instruções próprias. */
export const NO_AGENT_SKILLS = Object.freeze(Object.fromEntries(AGENT_SKILLS.map((skill) => [skill.id, false])));

/** Pasta virtual onde o agente de fundo encontra os SKILL.md (um diretório por skill). */
export const AGENT_SKILLS_ROOT = "/skills/";

/**
 * Arquivos SKILL.md das skills ligadas, no formato que o Deep Agents lê do estado do agente.
 * Só entram skills ligadas em Configurações; o conteúdo vem do catálogo, nunca do cliente.
 */
export function agentSkillFiles(enabledSkills = {}, now = new Date().toISOString()) {
  const files = {};
  for (const skill of AGENT_SKILLS) {
    if (enabledSkills[skill.id] === false) continue;
    files[`${AGENT_SKILLS_ROOT}${skill.slug}/SKILL.md`] = {
      content: skill.skillMd,
      mimeType: "text/markdown",
      created_at: now,
      modified_at: now,
    };
  }
  return files;
}

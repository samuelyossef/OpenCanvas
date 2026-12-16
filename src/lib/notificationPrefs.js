// Categorias e preferências das notificações do espaço.branco.
// Tudo fica local: as preferências vão para o localStorage e a Notification API
// do navegador é usada só para avisar quando a aba está em segundo plano.

export const NOTIFICATION_CATEGORIES = [
  {
    id: "responses",
    label: "Respostas concluídas",
    description: "Quando a IA termina de gerar uma resposta.",
  },
  {
    id: "permissions",
    label: "Perguntas e pedidos de permissão",
    description: "Quando uma ferramenta (ex.: Google Workspace) pede sua aprovação.",
  },
  {
    id: "activity",
    label: "Atividade do Canvas e do projeto",
    description: "Exportações, conversas renomeadas, ações rápidas e conexões.",
  },
  {
    id: "errors",
    label: "Erros do provedor e falhas",
    description: "Falhas de geração, Canvas, leitura de voz e login.",
  },
];

// Itens da lista original que não têm origem neste app (não são oferecidos como opção).
export const NOT_APPLICABLE_NOTIFICATIONS = [
  "Notificações push de outros apps",
  "Tarefas agendadas",
  "Atualizações e permissões de sessões do Code",
  "Mensagens do Dispatch",
];

const CATEGORY_IDS = NOTIFICATION_CATEGORIES.map((c) => c.id);

export const DEFAULT_NOTIFICATION_PREFS = {
  // Central de notificações e aviso na tela (toast) por categoria.
  inApp: { responses: true, permissions: true, activity: true, errors: true },
  // Notificação do sistema (navegador) quando a aba está oculta. Desligada por padrão.
  browser: { responses: false, permissions: false, activity: false, errors: false },
};

export function isNotificationCategory(id) {
  return CATEGORY_IDS.includes(id);
}

/** Normaliza preferências vindas do localStorage, preenchendo o que faltar com o padrão. */
export function normalizeNotificationPrefs(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const pick = (group) => {
    const values = source[group] && typeof source[group] === "object" ? source[group] : {};
    return CATEGORY_IDS.reduce((acc, id) => {
      const fallback = DEFAULT_NOTIFICATION_PREFS[group][id];
      acc[id] = typeof values[id] === "boolean" ? values[id] : fallback;
      return acc;
    }, {});
  };
  return { inApp: pick("inApp"), browser: pick("browser") };
}

export function loadNotificationPrefs(storage) {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    return normalizeNotificationPrefs(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeNotificationPrefs(null);
  }
}

export function saveNotificationPrefs(storage, prefs) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(normalizeNotificationPrefs(prefs)));
  } catch {
    // armazenamento cheio ou bloqueado: as preferências valem só nesta sessão
  }
}

export const STORAGE_KEY = "espaco_branco_notif_prefs_v1";

/** Uma notificação deve aparecer na central/toast para esta categoria? */
export function shouldShowInApp(prefs, category) {
  if (!isNotificationCategory(category)) return true;
  return prefs.inApp[category] !== false;
}

/**
 * Deve disparar a Notification do navegador?
 * Só com a aba oculta, permissão concedida e a categoria ligada.
 */
export function shouldSendBrowserNotification({ prefs, category, hidden, permission }) {
  if (!hidden || permission !== "granted") return false;
  if (!isNotificationCategory(category)) return false;
  return prefs.browser[category] === true;
}

/** Categoria padrão quando quem chama não informa uma. */
export function defaultCategoryFor(type) {
  return type === "error" ? "errors" : "activity";
}

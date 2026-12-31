// Histórico da central de notificações: guarda tudo o que a central viu, para a página de notificações.
// Fica só no localStorage deste navegador. Funções (ações com botão) não são gravadas.

export const HISTORY_STORAGE_KEY = "espaco_branco_notif_history_v1";
export const MAX_NOTIFICATION_HISTORY = 200;
export const NOTIFICATION_FILTERS = ["all", "unread", "success", "alerts"];

const TYPES = ["message", "success", "warning", "error"];
const DAY_MS = 24 * 60 * 60 * 1000;

/** Keeps only the fields of a stored notification that the app can rely on. */
export function normalizeHistoryItem(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (typeof raw.id !== "string" || typeof raw.title !== "string") return null;
  return {
    id: raw.id,
    title: raw.title,
    detail: typeof raw.detail === "string" ? raw.detail : "",
    type: TYPES.includes(raw.type) ? raw.type : "message",
    category: typeof raw.category === "string" ? raw.category : "activity",
    at: Number.isFinite(raw.at) ? raw.at : 0,
    unread: raw.unread === true,
    actionTarget: typeof raw.actionTarget === "string" ? raw.actionTarget : null,
    actions: null,
  };
}

/** Reads the stored history; a broken or missing value gives an empty list. */
export function loadNotificationHistory(storage) {
  try {
    const raw = storage?.getItem(HISTORY_STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return list
      .map(normalizeHistoryItem)
      .filter(Boolean)
      .slice(0, MAX_NOTIFICATION_HISTORY);
  } catch {
    return [];
  }
}

/** Writes the history without the in-memory action buttons, which cannot be stored. */
export function saveNotificationHistory(storage, items) {
  try {
    const plain = items
      .slice(0, MAX_NOTIFICATION_HISTORY)
      .map((n) => ({ ...n, actions: undefined }));
    storage?.setItem(HISTORY_STORAGE_KEY, JSON.stringify(plain));
  } catch {
    // armazenamento cheio ou bloqueado: o histórico vale só nesta sessão
  }
}

/** Adds a notification at the top and keeps the newest MAX_NOTIFICATION_HISTORY. */
export function pushNotification(items, entry) {
  return [entry, ...items].slice(0, MAX_NOTIFICATION_HISTORY);
}

export function markAllRead(items) {
  return items.map((n) => (n.unread ? { ...n, unread: false } : n));
}

export function markOneRead(items, id) {
  return items.map((n) => (n.id === id && n.unread ? { ...n, unread: false } : n));
}

export function countUnread(items) {
  return items.reduce((total, n) => total + (n.unread ? 1 : 0), 0);
}

export function filterNotifications(items, filter) {
  switch (filter) {
    case "unread":
      return items.filter((n) => n.unread);
    case "success":
      return items.filter((n) => n.type === "success");
    case "alerts":
      return items.filter((n) => n.type === "warning" || n.type === "error");
    default:
      return items;
  }
}

/** Local calendar day as "y-m-d", so that notifications group by the day the person lived it. */
export function dayKeyOf(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** Groups newest-first items by local day, keeping their order. */
export function groupNotificationsByDay(items) {
  const groups = [];
  const byKey = new Map();
  for (const item of items) {
    const key = dayKeyOf(item.at);
    let group = byKey.get(key);
    if (!group) {
      group = { key, at: item.at, items: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

/** Key of the day before the given moment, for the "Ontem" label. */
export function yesterdayKeyOf(now = Date.now()) {
  return dayKeyOf(now - DAY_MS);
}

export function formatNotificationTime(at, locale = "pt-BR") {
  if (!at) return "";
  return new Date(at).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
}

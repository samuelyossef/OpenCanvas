import { t } from "../i18n/index.js";
// Categories and preferences for espaço.branco notifications.
// Everything stays local: preferences go to localStorage and the Notification API
// in the browser is used only to alert when the tab is in the background.

export const NOTIFICATION_CATEGORIES = [
  {
    id: "responses",
    get label() { return t("notif.cat.responses.label"); },
    get description() { return t("notif.cat.responses.desc"); },
  },
  {
    id: "permissions",
    get label() { return t("notif.cat.permissions.label"); },
    get description() { return t("notif.cat.permissions.desc"); },
  },
  {
    id: "activity",
    get label() { return t("notif.cat.activity.label"); },
    get description() { return t("notif.cat.activity.desc"); },
  },
  {
    id: "errors",
    get label() { return t("notif.cat.errors.label"); },
    get description() { return t("notif.cat.errors.desc"); },
  },
];

// Items from the original list that have no origin in this app (they are not offered as options).
export function notApplicableNotifications() {
  return [
    t("notif.na.push"),
    t("notif.na.scheduled"),
    t("notif.na.code"),
    t("notif.na.dispatch"),
  ];
}

const CATEGORY_IDS = NOTIFICATION_CATEGORIES.map((c) => c.id);

export const DEFAULT_NOTIFICATION_PREFS = {
  // Central de notificações e aviso na tela (toast) por categoria.
  inApp: { responses: true, permissions: true, activity: true, errors: true },
  // System (browser) notification when the tab is hidden. Off by default.
  browser: { responses: false, permissions: false, activity: false, errors: false },
};

export function isNotificationCategory(id) {
  return CATEGORY_IDS.includes(id);
}

/** Normalizes preferences coming from localStorage, filling missing values with defaults. */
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

/** Should a notification appear in the center/toast for this category? */
export function shouldShowInApp(prefs, category) {
  if (!isNotificationCategory(category)) return true;
  return prefs.inApp[category] !== false;
}

/**
 * Should the browser Notification be fired?
 * Only with the tab hidden, permission granted, and the category on.
 */
export function shouldSendBrowserNotification({ prefs, category, hidden, permission }) {
  if (!hidden || permission !== "granted") return false;
  if (!isNotificationCategory(category)) return false;
  return prefs.browser[category] === true;
}

/** Default category when the caller does not provide one. */
export function defaultCategoryFor(type) {
  return type === "error" ? "errors" : "activity";
}

import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_NOTIFICATION_PREFS,
  defaultCategoryFor,
  loadNotificationPrefs,
  normalizeNotificationPrefs,
  saveNotificationPrefs,
  shouldSendBrowserNotification,
  shouldShowInApp,
  STORAGE_KEY,
} from "./notificationPrefs.js";

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
  };
}

test("padrão: tudo na central, nada no navegador", () => {
  const prefs = normalizeNotificationPrefs(null);
  assert.deepEqual(prefs, DEFAULT_NOTIFICATION_PREFS);
  assert.equal(Object.values(prefs.browser).some(Boolean), false);
});

test("valores inválidos ou ausentes caem para o padrão", () => {
  const prefs = normalizeNotificationPrefs({ inApp: { errors: "não", responses: false }, browser: 5 });
  assert.equal(prefs.inApp.errors, true);
  assert.equal(prefs.inApp.responses, false);
  assert.equal(prefs.inApp.activity, true);
  assert.equal(prefs.browser.permissions, false);
});

test("categorias desconhecidas são ignoradas na normalização", () => {
  const prefs = normalizeNotificationPrefs({ inApp: { tarefas: false } });
  assert.equal("tarefas" in prefs.inApp, false);
});

test("salva e recarrega preferências no armazenamento", () => {
  const storage = memoryStorage();
  const next = normalizeNotificationPrefs({ inApp: { activity: false }, browser: { errors: true } });
  saveNotificationPrefs(storage, next);
  assert.ok(storage.getItem(STORAGE_KEY));
  assert.deepEqual(loadNotificationPrefs(storage), next);
});

test("JSON corrompido no armazenamento não quebra o carregamento", () => {
  const storage = memoryStorage({ [STORAGE_KEY]: "{não é json" });
  assert.deepEqual(loadNotificationPrefs(storage), DEFAULT_NOTIFICATION_PREFS);
});

test("central respeita a categoria desligada", () => {
  const prefs = normalizeNotificationPrefs({ inApp: { responses: false } });
  assert.equal(shouldShowInApp(prefs, "responses"), false);
  assert.equal(shouldShowInApp(prefs, "errors"), true);
  assert.equal(shouldShowInApp(prefs, "categoria-inexistente"), true);
});

test("navegador só avisa com aba oculta, permissão concedida e categoria ligada", () => {
  const prefs = normalizeNotificationPrefs({ browser: { permissions: true } });
  const base = { prefs, category: "permissions", hidden: true, permission: "granted" };
  assert.equal(shouldSendBrowserNotification(base), true);
  assert.equal(shouldSendBrowserNotification({ ...base, hidden: false }), false);
  assert.equal(shouldSendBrowserNotification({ ...base, permission: "default" }), false);
  assert.equal(shouldSendBrowserNotification({ ...base, permission: "denied" }), false);
  assert.equal(shouldSendBrowserNotification({ ...base, category: "errors" }), false);
});

test("categoria padrão: erro vai para falhas, o resto para atividade", () => {
  assert.equal(defaultCategoryFor("error"), "errors");
  assert.equal(defaultCategoryFor("success"), "activity");
  assert.equal(defaultCategoryFor("warning"), "activity");
  assert.equal(defaultCategoryFor("message"), "activity");
});

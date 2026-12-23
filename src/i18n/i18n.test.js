import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  },
};

const i18n = await import("./index.js");

beforeEach(() => store.clear());

test("English is the default language", () => {
  assert.equal(i18n.getLanguage(), "en");
});

test("Spanish is a selectable language", () => {
  store.set(i18n.LANGUAGE_STORAGE, "es");
  assert.equal(i18n.getLanguage(), "es");
  assert.equal(i18n.t("settings.language", {}, "es"), "Idioma");
  assert.equal(i18n.LANGUAGES.es, "Español");
});

test("an unknown stored language falls back to English", () => {
  store.set(i18n.LANGUAGE_STORAGE, "fr");
  assert.equal(i18n.getLanguage(), "en");
});

test("setLanguage stores the choice and notifies subscribers", () => {
  const seen = [];
  const off = i18n.subscribeLanguage((lang) => seen.push(lang));
  i18n.setLanguage("pt");
  off();
  assert.equal(i18n.getLanguage(), "pt");
  assert.deepEqual(seen, ["pt"]);
});

test("t falls back to English, then to the key itself", () => {
  assert.equal(i18n.t("settings.language", {}, "pt"), "Idioma");
  assert.equal(i18n.t("settings.language", {}, "en"), "Language");
  assert.equal(i18n.t("missing.key", {}, "pt"), "missing.key");
});

test("t replaces {name} placeholders and keeps unknown ones", () => {
  assert.equal(i18n.t("demo.count", { n: 3 }, "en"), "You have 3 chats");
  assert.equal(i18n.t("demo.count", { n: 3 }, "pt"), "Você tem 3 conversas");
  assert.equal(i18n.t("demo.count", {}, "en"), "You have {n} chats");
});

test("pt and es have the same keys and placeholders as en", async () => {
  const load = async (lang) => (await import(`./${lang}.js`)).default;
  const shape = (dict) =>
    Object.keys(dict).sort().map((key) => [key, (dict[key].match(/\{\w+\}/g) || []).sort()]);
  const en = shape(await load("en"));
  for (const lang of ["pt", "es"]) assert.deepEqual(shape(await load(lang)), en, lang);
});

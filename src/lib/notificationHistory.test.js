import { test } from "node:test";
import assert from "node:assert/strict";

import {
  HISTORY_STORAGE_KEY,
  MAX_NOTIFICATION_HISTORY,
  countUnread,
  dayKeyOf,
  filterNotifications,
  groupNotificationsByDay,
  loadNotificationHistory,
  markAllRead,
  markOneRead,
  pushNotification,
  saveNotificationHistory,
} from "./notificationHistory.js";

function fakeStorage(initial = null) {
  const data = new Map();
  if (initial !== null) data.set(HISTORY_STORAGE_KEY, initial);
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    raw: () => data.get(HISTORY_STORAGE_KEY),
  };
}

function item(id, overrides = {}) {
  return { id, title: `t${id}`, detail: "", type: "message", category: "activity", at: 1, unread: true, actionTarget: null, actions: null, ...overrides };
}

test("a missing or broken stored history loads as empty", () => {
  assert.deepEqual(loadNotificationHistory(fakeStorage()), []);
  assert.deepEqual(loadNotificationHistory(fakeStorage("{not json")), []);
  assert.deepEqual(loadNotificationHistory(fakeStorage('{"a":1}')), []);
  assert.deepEqual(loadNotificationHistory(undefined), []);
});

test("loading drops invalid entries and fills missing fields", () => {
  const stored = JSON.stringify([
    { id: "a", title: "Erro", type: "error", at: 5, unread: true },
    { id: 7, title: "sem id válido" },
    null,
    { id: "b", title: "Sem tipo", type: "weird", at: "x" },
  ]);
  const loaded = loadNotificationHistory(fakeStorage(stored));
  assert.equal(loaded.length, 2);
  assert.equal(loaded[0].type, "error");
  assert.equal(loaded[0].category, "activity");
  assert.equal(loaded[1].type, "message");
  assert.equal(loaded[1].at, 0);
  assert.equal(loaded[1].unread, false);
  assert.equal(loaded[0].actions, null);
});

test("saving never writes action functions", () => {
  const storage = fakeStorage();
  const withAction = item("x", { actions: [{ label: "Tentar", run: () => {} }] });
  saveNotificationHistory(storage, [withAction]);
  const stored = JSON.parse(storage.raw());
  assert.equal(stored.length, 1);
  assert.equal("actions" in stored[0], false);
  assert.equal(stored[0].id, "x");
});

test("the stored history is capped at the maximum", () => {
  const many = Array.from({ length: MAX_NOTIFICATION_HISTORY + 15 }, (_, i) => item(String(i)));
  const storage = fakeStorage();
  saveNotificationHistory(storage, many);
  assert.equal(JSON.parse(storage.raw()).length, MAX_NOTIFICATION_HISTORY);
  assert.equal(pushNotification(many, item("new")).length, MAX_NOTIFICATION_HISTORY);
});

test("pushNotification puts the newest entry first", () => {
  const list = pushNotification([item("1")], item("2"));
  assert.deepEqual(list.map((n) => n.id), ["2", "1"]);
});

test("read state: mark one and mark all", () => {
  const list = [item("1"), item("2"), item("3", { unread: false })];
  assert.equal(countUnread(list), 2);
  const oneRead = markOneRead(list, "1");
  assert.equal(countUnread(oneRead), 1);
  assert.equal(countUnread(markAllRead(list)), 0);
  assert.equal(list[0].unread, true, "the original list is not mutated");
});

test("filters: all, unread, success and alerts", () => {
  const list = [
    item("1", { type: "success", unread: false }),
    item("2", { type: "warning" }),
    item("3", { type: "error" }),
    item("4", { type: "message" }),
  ];
  assert.equal(filterNotifications(list, "all").length, 4);
  assert.deepEqual(filterNotifications(list, "unread").map((n) => n.id), ["2", "3", "4"]);
  assert.deepEqual(filterNotifications(list, "success").map((n) => n.id), ["1"]);
  assert.deepEqual(filterNotifications(list, "alerts").map((n) => n.id), ["2", "3"]);
  assert.equal(filterNotifications(list, "unknown").length, 4);
});

test("groupNotificationsByDay keeps order and groups by local day", () => {
  const day = new Date(2026, 11, 30, 12).getTime();
  const list = [
    item("1", { at: day + 3600000 }),
    item("2", { at: day }),
    item("3", { at: day - 86400000 }),
  ];
  const groups = groupNotificationsByDay(list);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].key, dayKeyOf(day + 3600000));
  assert.deepEqual(groups[0].items.map((n) => n.id), ["1", "2"]);
  assert.deepEqual(groups[1].items.map((n) => n.id), ["3"]);
});

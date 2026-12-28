// Tasks, their steps and the record of app writes, in a local SQLite file. API keys are never stored.
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";

export const STATUSES = ["queued", "running", "waiting_approval", "interrupted", "done", "failed", "cancelled"];

const SCHEMA = `
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY, prompt TEXT NOT NULL, config TEXT NOT NULL, status TEXT NOT NULL,
    result TEXT, error TEXT, pending TEXT, calls INTEGER NOT NULL DEFAULT 0,
    tokens_in INTEGER NOT NULL DEFAULT 0, tokens_out INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS steps (
    id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT NOT NULL, type TEXT NOT NULL, slug TEXT,
    input TEXT, output TEXT, status TEXT NOT NULL, created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS writes (
    task_id TEXT NOT NULL, call_key TEXT NOT NULL, status TEXT NOT NULL, output TEXT,
    PRIMARY KEY (task_id, call_key)
  );
`;

const parse = (text) => (text ? JSON.parse(text) : null);

function toTask(row) {
  if (!row) return null;
  return {
    id: row.id,
    prompt: row.prompt,
    config: parse(row.config),
    status: row.status,
    result: row.result,
    error: row.error,
    pending: parse(row.pending),
    calls: row.calls,
    tokensIn: row.tokens_in,
    tokensOut: row.tokens_out,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createTaskStore(file) {
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);

  const get = (id) => toTask(one("SELECT * FROM tasks WHERE id = ?", id));

  return {
    get,
    list: () => all("SELECT * FROM tasks ORDER BY created_at DESC, rowid DESC LIMIT 100").map(toTask),

    create({ prompt, config }) {
      const id = randomUUID();
      const now = Date.now();
      run(
        "INSERT INTO tasks (id, prompt, config, status, created_at, updated_at) VALUES (?, ?, ?, 'queued', ?, ?)",
        id, prompt, JSON.stringify(config), now, now,
      );
      return get(id);
    },

    /** Changes status, only from one of `from` when given. Returns false when the task had another status. */
    setStatus(id, status, { from, result = null, error = null, pending = null } = {}) {
      const guard = from ? ` AND status IN (${from.map(() => "?").join(",")})` : "";
      const changed = run(
        `UPDATE tasks SET status = ?, result = ?, error = ?, pending = ?, updated_at = ? WHERE id = ?${guard}`,
        status, result, error, pending ? JSON.stringify(pending) : null, Date.now(), id, ...(from ?? []),
      );
      return changed.changes > 0;
    },

    /** After a restart the keys are gone, so unfinished tasks wait for the person. */
    interruptUnfinished() {
      run("UPDATE tasks SET status = 'interrupted', updated_at = ? WHERE status IN ('queued', 'running')", Date.now());
    },

    addUsage(id, { calls = 0, tokensIn = 0, tokensOut = 0 }) {
      run(
        "UPDATE tasks SET calls = calls + ?, tokens_in = tokens_in + ?, tokens_out = tokens_out + ?, updated_at = ? WHERE id = ?",
        calls, tokensIn, tokensOut, Date.now(), id,
      );
    },

    addStep(taskId, { type, slug = null, input = null, output = null, status = "done" }) {
      run(
        "INSERT INTO steps (task_id, type, slug, input, output, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        taskId, type, slug, input, output, status, Date.now(),
      );
    },

    steps: (taskId) =>
      all("SELECT id, type, slug, input, output, status, created_at AS createdAt FROM steps WHERE task_id = ? ORDER BY id", taskId),

    getWrite: (taskId, callKey) => one("SELECT status, output FROM writes WHERE task_id = ? AND call_key = ?", taskId, callKey) ?? null,
    startWrite(taskId, callKey) {
      run("INSERT INTO writes (task_id, call_key, status) VALUES (?, ?, 'started')", taskId, callKey);
    },
    finishWrite(taskId, callKey, output) {
      run("UPDATE writes SET status = 'done', output = ? WHERE task_id = ? AND call_key = ?", output, taskId, callKey);
    },

    remove(id) {
      run("DELETE FROM steps WHERE task_id = ?", id);
      run("DELETE FROM writes WHERE task_id = ?", id);
      run("DELETE FROM tasks WHERE id = ?", id);
    },

    close: () => db.close(),
  };
}

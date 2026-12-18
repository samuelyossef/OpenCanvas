// Histórico de versões do Canvas. Puro e testável no node: quem chama decide
// when to create the snapshot and how to persist it.

export const MAX_VERSIONS = 6;
// Character budget for the contents of a conversation's versions.
export const MAX_TOTAL_CHARS = 400_000;

function isValidVersion(version) {
  return Boolean(version && typeof version === "object" && typeof version.content === "string");
}

export function totalChars(versions = []) {
  return (Array.isArray(versions) ? versions : []).reduce(
    (sum, version) => sum + String(version?.content || "").length,
    0
  );
}

/**
 * Adds a snapshot to the end of the list, ignoring a repeat of the most recent one and
 * podando os antigos por quantidade e por orçamento de caracteres.
 */
export function addVersion(versions = [], entry, options = {}) {
  const max = Math.max(1, Number(options.max) || MAX_VERSIONS);
  const maxChars = Math.max(0, Number(options.maxChars) || MAX_TOTAL_CHARS);
  const now = Number(options.now) || Date.now();

  const list = (Array.isArray(versions) ? versions : []).filter(isValidVersion);
  const content = String(entry?.content ?? "");
  const title = String(entry?.title ?? "");
  if (!content.trim() && !title.trim()) return list;

  const newest = list[list.length - 1];
  if (newest && newest.content === content && newest.title === title) return list;

  const next = [...list, { id: `v-${now}-${list.length}`, createdAt: now, title, content }];

  while (next.length > 1 && (next.length > max || totalChars(next) > maxChars)) {
    next.shift();
  }

  return next;
}

export function findVersion(versions = [], id) {
  if (!id || !Array.isArray(versions)) return null;
  return versions.find((version) => version?.id === id) || null;
}

/**
 * Slim version for localStorage: only known fields and no empty content,
 * keeping the most recent snapshots within the limit.
 */
export function versionsForStorage(versions = [], options = {}) {
  const max = Math.max(1, Number(options.max) || MAX_VERSIONS);
  const list = (Array.isArray(versions) ? versions : [])
    .filter(isValidVersion)
    .filter((version) => String(version.content || "").trim())
    .slice(-max)
    .map((version) => ({
      id: String(version.id || ""),
      createdAt: Number(version.createdAt) || 0,
      title: String(version.title || ""),
      content: String(version.content || ""),
    }));
  return list;
}

/**
 * Patch to restore a version in the canvas. Returns null if the version is not
 * valid. The caller applies the patch through app state, not through localStorage.
 */
export function restoreFromVersion(version) {
  if (!isValidVersion(version)) return null;
  const patch = { content: String(version.content) };
  if (String(version.title || "").trim()) patch.title = String(version.title);
  return patch;
}

/**
 * Saves the current document as a new version, only when the user asks for it.
 * Returns { saved, canvasData }: saved is false when there is nothing to save or
 * the current content equals the most recent saved version.
 */
export function saveCanvasVersion(canvasData = {}, options = {}) {
  const title = String(canvasData?.title ?? "");
  const content = String(canvasData?.content ?? "");
  if (!content.trim() && !title.trim()) return { saved: false, canvasData };

  const existing = versionsForStorage(canvasData?.versions);
  const newest = existing[existing.length - 1];
  if (newest && newest.content === content && newest.title === title) {
    return { saved: false, canvasData };
  }

  return {
    saved: true,
    canvasData: { ...canvasData, versions: addVersion(canvasData?.versions, { title, content }, options) },
  };
}

/**
 * A version is kept only when a new document is created on top of the current one: the text being
 * replaced becomes a version. Returns the versions list to save with the new document. No change
 * (or nothing to keep) returns the list as it is.
 */
export function versionsBeforeReplace(canvasData, nextContent, options = {}) {
  const versions = Array.isArray(canvasData?.versions) ? canvasData.versions : [];
  const previous = String(canvasData?.content ?? "");
  if (!previous.trim() || previous === String(nextContent ?? "")) return versions;
  return addVersion(versions, { title: canvasData?.title || "", content: previous }, options);
}

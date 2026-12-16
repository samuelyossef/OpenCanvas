// Histórico de versões do Canvas. Puro e testável no node: quem chama decide
// quando criar o snapshot e como persistir.

export const MAX_VERSIONS = 6;
// Orçamento de caracteres para os conteúdos das versões de uma conversa.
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
 * Adiciona um snapshot ao fim da lista, ignorando repetição do mais recente e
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
 * Versão enxuta para o localStorage: só os campos conhecidos e sem conteúdo
 * vazio, mantendo os snapshots mais recentes dentro do limite.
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
 * Patch para restaurar uma versão no canvas. Devolve null se a versão não for
 * válida. Quem chama aplica o patch pelo estado do app, não pelo localStorage.
 */
export function restoreFromVersion(version) {
  if (!isValidVersion(version)) return null;
  const patch = { content: String(version.content) };
  if (String(version.title || "").trim()) patch.title = String(version.title);
  return patch;
}

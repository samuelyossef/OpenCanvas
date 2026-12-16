// Diff de linhas por LCS. Puro e sem dependências: usado na comparação de
// versões e, mais adiante, no diff de sugestões de documento.

export const MAX_DIFF_LINES = 2000;

function toLines(text) {
  const normalized = String(text ?? "").replace(/\r\n?/g, "\n");
  if (!normalized) return [];
  const withoutFinalBreak = normalized.endsWith("\n") ? normalized.slice(0, -1) : normalized;
  return withoutFinalBreak.split("\n");
}

/**
 * Compara dois textos linha a linha. Cada parte traz `type` ("same", "add" ou
 * "remove"), o texto e a posição em cada lado (1-based, null quando não existe).
 * Acima do limite, devolve um diff grosseiro (tudo removido e tudo adicionado).
 */
export function diffLines(before, after, options = {}) {
  const maxLines = Math.max(1, Number(options.maxLines) || MAX_DIFF_LINES);
  const a = toLines(before);
  const b = toLines(after);

  if (a.length + b.length > maxLines) {
    return [
      ...a.map((text, index) => ({ type: "remove", text, beforeLine: index + 1, afterLine: null })),
      ...b.map((text, index) => ({ type: "add", text, beforeLine: null, afterLine: index + 1 })),
    ];
  }

  const n = a.length;
  const m = b.length;
  const table = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i][j] =
        a[i] === b[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }

  const parts = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      parts.push({ type: "same", text: a[i], beforeLine: i + 1, afterLine: j + 1 });
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      parts.push({ type: "remove", text: a[i], beforeLine: i + 1, afterLine: null });
      i += 1;
    } else {
      parts.push({ type: "add", text: b[j], beforeLine: null, afterLine: j + 1 });
      j += 1;
    }
  }
  while (i < n) {
    parts.push({ type: "remove", text: a[i], beforeLine: i + 1, afterLine: null });
    i += 1;
  }
  while (j < m) {
    parts.push({ type: "add", text: b[j], beforeLine: null, afterLine: j + 1 });
    j += 1;
  }

  return parts;
}

export function summarizeDiff(parts = []) {
  const summary = { same: 0, added: 0, removed: 0 };
  for (const part of parts) {
    if (part.type === "add") summary.added += 1;
    else if (part.type === "remove") summary.removed += 1;
    else summary.same += 1;
  }
  return summary;
}

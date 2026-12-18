import { t } from "../i18n";
import React, { useMemo, useState } from "react";
import { findVersion, restoreFromVersion, versionsForStorage, versionsBeforeReplace } from "../lib/canvasVersions";
import { diffLines, summarizeDiff } from "../lib/textDiff";
import { toastStore } from "../lib/notifications";

const MAX_VISUAL_DIFF_LINES = 20;

/**
 * Painel de versões do canvas. Uma versão só existe quando o usuário clica em
 * "Salvar nova versão" (onSaveVersion). As versões vêm de canvasData.versions e a
 * restauração passa por onUpdateCanvasData, para o estado do App persistir a mudança.
 */
export default function CanvasComparePanel({ chatId, canvasData, onUpdateCanvasData, onSaveVersion }) {
  const [selectedVersion, setSelectedVersion] = useState(null);
  const [comparisonResult, setComparisonResult] = useState(null);
  const [error, setError] = useState(null);

  const versions = useMemo(
    () => versionsForStorage(canvasData?.versions),
    [canvasData?.versions]
  );

  const handleSaveVersion = () => {
    setError(null);
    if (typeof onSaveVersion !== "function") return;
    const saved = onSaveVersion(chatId);
    toastStore.add({
      text: saved ? t("compare.saveVersionDone") : t("compare.saveVersionNoChange"),
      tone: saved ? "success" : "neutral",
      duration: 3800,
    });
  };

  const handleCompare = () => {
    setError(null);
    setComparisonResult(null);

    if (versions.length < 2) {
      toastStore.add({ text: t("compare.needTwo"), tone: "neutral", duration: 4000 });
      return;
    }

    const recent = versions[versions.length - 1];
    const older = versions[versions.length - 2];
    const parts = diffLines(recent.content, older.content);
    const summary = summarizeDiff(parts);

    setComparisonResult({
      recent,
      older,
      diff: parts,
      summary,
      visualPreview: parts.slice(0, MAX_VISUAL_DIFF_LINES),
    });
  };

  const handleRestore = () => {
    setError(null);
    const version = findVersion(versions, selectedVersion);
    const patch = restoreFromVersion(version);
    if (!patch) {
      setError(t("compare.chooseVersion"));
      return;
    }
    if (!chatId || typeof onUpdateCanvasData !== "function") {
      setError(t("compare.restoreFailed"));
      return;
    }

    // The text being replaced becomes a version, so the restore can be undone from the list.
    onUpdateCanvasData({ ...patch, versions: versionsBeforeReplace(canvasData, patch.content) }, chatId);
    toastStore.add({ text: t("compare.restored"), tone: "success", duration: 3800 });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-neutral-800">{t("compare.title")}</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSaveVersion}
            disabled={!chatId}
            className="inline-flex cursor-pointer items-center rounded-full bg-neutral-900 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t("compare.saveVersion")}
          </button>
          <button
            type="button"
            onClick={handleCompare}
            disabled={versions.length < 2}
            className="inline-flex cursor-pointer items-center rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t("compare.compare")}
          </button>
        </div>
      </div>

      {versions.length === 0 ? (
        <p className="text-sm text-neutral-500">{t("compare.empty")}</p>
      ) : (
        <ul className="space-y-1">
          {versions.map((version) => (
            <li key={version.id}>
              <button
                type="button"
                onClick={() => setSelectedVersion(version.id)}
                className={`w-full cursor-pointer rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                  selectedVersion === version.id
                    ? "bg-white font-medium text-neutral-900 shadow-sm"
                    : "text-neutral-600 hover:bg-white"
                }`}
              >
                {version.title || t("compare.untitled")} · {new Date(version.createdAt).toLocaleString()}
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <strong>{t("compare.error")}:</strong> {error}
        </div>
      )}

      {versions.length > 0 && (
        <div>
          <button
            type="button"
            onClick={handleRestore}
            disabled={selectedVersion === null || !chatId}
            className="inline-flex cursor-pointer items-center rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t("compare.restore")}
          </button>
        </div>
      )}

      {comparisonResult && (
        <div className="rounded-lg border border-neutral-200 bg-white p-3">
          <h3 className="mb-2 text-sm font-medium text-neutral-700">{t("compare.comparison")}</h3>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-neutral-100 text-neutral-700">
                  <th className="px-2 py-1 text-left">{t("compare.line")}</th>
                  <th className="px-2 py-1 text-left">{t("compare.before")}</th>
                  <th className="px-2 py-1 text-left">{t("compare.after")}</th>
                  <th className="px-2 py-1 text-center">{t("compare.type")}</th>
                </tr>
              </thead>
              <tbody>
                {comparisonResult.visualPreview.map((part, index) => (
                  <tr key={index} className="border-b border-neutral-100">
                    <td className="px-2 py-1 text-neutral-500">{part.beforeLine || "-"}</td>
                    <td className="px-2 py-1">{part.beforeLine ? part.text : "-"}</td>
                    <td className="px-2 py-1">{part.afterLine ? part.text : "-"}</td>
                    <td className="px-2 py-1 text-center font-medium">{part.type}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-3 text-sm text-neutral-600">
            {t("compare.summary", {
              same: comparisonResult.summary.same,
              added: comparisonResult.summary.added,
              removed: comparisonResult.summary.removed,
            })}
          </p>
        </div>
      )}
    </div>
  );
}

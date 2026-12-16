import React, { useMemo, useState } from "react";
import { findVersion, restoreFromVersion, versionsForStorage } from "../lib/canvasVersions";
import { diffLines, summarizeDiff } from "../lib/textDiff";
import { toastStore } from "../lib/notifications";

const MAX_VISUAL_DIFF_LINES = 20;

/**
 * Painel de versões do canvas. As versões vêm de canvasData.versions e a
 * restore goes through onUpdateCanvasData (App state, which persists), not
 * through localStorage, so the App does not overwrite the change later.
 */
export default function CanvasComparePanel({ chatId, canvasData, onUpdateCanvasData }) {
  const [selectedVersion, setSelectedVersion] = useState(null);
  const [comparisonResult, setComparisonResult] = useState(null);
  const [error, setError] = useState(null);

  const versions = useMemo(
    () => versionsForStorage(canvasData?.versions),
    [canvasData?.versions]
  );

  const handleCompare = () => {
    setError(null);
    setComparisonResult(null);

    if (versions.length < 2) {
      toastStore.add({ text: "Precisa de pelo menos duas versões para comparar", tone: "neutral", duration: 4000 });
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
      setError("Escolha uma versão para restaurar");
      return;
    }
    if (!chatId || typeof onUpdateCanvasData !== "function") {
      setError("Não foi possível restaurar esta versão");
      return;
    }

    onUpdateCanvasData(patch, chatId);
    toastStore.add({ text: "Versão restaurada com sucesso", tone: "success", duration: 3800 });
  };

  return (
    <div className="p-4 bg-white rounded-lg shadow-sm">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-semibold text-gray-800">Comparar Versões</h2>
        <button
          onClick={handleCompare}
          disabled={versions.length < 2}
          className="px-3 py-1 bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:opacity-50"
        >
          Comparar
        </button>
      </div>

      {versions.length === 0 ? (
        <p className="text-sm text-gray-500">Ainda não há versões salvas neste documento.</p>
      ) : (
        <ul className="mb-4 space-y-1">
          {versions.map((version) => (
            <li key={version.id}>
              <button
                type="button"
                onClick={() => setSelectedVersion(version.id)}
                className={`w-full text-left px-3 py-2 rounded-md text-sm ${
                  selectedVersion === version.id ? "bg-gray-100 font-medium" : "hover:bg-gray-50"
                }`}
              >
                {version.title || "Documento"} · {new Date(version.createdAt).toLocaleString()}
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md">
          <strong>Erro:</strong> {error}
        </div>
      )}

      <div className="mt-6">
        <button
          onClick={handleRestore}
          disabled={selectedVersion === null || !chatId}
          className="px-3 py-1 bg-green-500 text-white rounded-md hover:bg-green-600 disabled:opacity-50"
        >
          Restaurar
        </button>
      </div>

      {comparisonResult && (
        <div className="mt-6 p-3 bg-gray-50 border border-gray-200 rounded-md">
          <h3 className="font-medium text-gray-700 mb-2">Comparação de Conteúdo</h3>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-100">
                  <th className="text-left">Linha</th>
                  <th className="text-left">Antes</th>
                  <th className="text-left">Depois</th>
                  <th className="text-center">Tipo</th>
                </tr>
              </thead>
              <tbody>
                {comparisonResult.visualPreview.map((part, index) => (
                  <tr key={index} className="border-b">
                    <td className="px-2 py-1 text-gray-700">{part.beforeLine || "-"}</td>
                    <td className="px-2 py-1">{part.beforeLine ? part.text : "-"}</td>
                    <td className="px-2 py-1">{part.afterLine ? part.text : "-"}</td>
                    <td className="px-2 py-1 text-center font-medium">{part.type}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-3">
            <p className="text-sm text-gray-600">
              Resumo: {comparisonResult.summary.same} iguais, {comparisonResult.summary.added} adicionadas, {comparisonResult.summary.removed} removidas
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

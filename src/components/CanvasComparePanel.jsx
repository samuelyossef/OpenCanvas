import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import { versionsForStorage, addVersion, findVersion, totalChars } from "../lib/canvasVersions";
import { diffLines, summarizeDiff } from "../lib/textDiff";
import { toastStore } from "../lib/notifications";
import { STORAGE_KEYS } from "../config/constants";

const MAX_VISUAL_DIFF_LINES = 20;

export default function CanvasComparePanel({ chatId }) {
  const [chats, setChats] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedVersion, setSelectedVersion] = useState(null);
  const [comparisonResult, setComparisonResult] = useState(null);
  const [error, setError] = useState(null);

  // Load chats with version tracking
  useEffect(() => {
    if (!chatId) return;

    // Load chats from localStorage
    const storedChats = JSON.parse(localStorage.getItem(STORAGE_KEYS.chats) || "[]");
    setChats(storedChats);
  }, [chatId]);

  // Handle canvas data updates by creating snapshots
  const handleCanvasUpdate = useCallback(
    (canvasData) => {
      // Create snapshot of current canvas data
      const snapshot = {
        id: `v-${Date.now()}-${chatId}`,
        createdAt: Date.now(),
        title: canvasData.title || "Documento",
        content: canvasData.content || "",
        mode: canvasData.mode || "text",
        isResearchArtifact: Boolean(canvasData.isResearchArtifact),
        sources: canvasData.sources || [],
      };

      // Update chats with new snapshot
      const newChats = [...chats];
      const chatIndex = newChats.findIndex((c) => c.id === chatId);
      if (chatIndex === -1) {
        // New chat
        newChats.push({
          id: chatId,
          title: "Untitled",
          canvasData: snapshot,
          messages: [],
          archived: false,
          updatedAt: Date.now(),
        });
      } else {
        // Update existing chat
        newChats[chatIndex] = {
          ...newChats[chatIndex],
          canvasData: snapshot,
          updatedAt: Date.now(),
        };
      }
      setChats(newChats);

      // Save to localStorage
      localStorage.setItem(STORAGE_KEYS.chats, JSON.stringify(newChats));
    },
    [chatId, chats]
  );

  // Load chats again after canvas updates
  useEffect(() => {
    if (chatId) {
      const storedChats = JSON.parse(localStorage.getItem(STORAGE_KEYS.chats) || "[]");
      setChats(storedChats);
    }
  }, []);

  const handleCompare = async () => {
    setLoading(true);
    setError(null);
    setComparisonResult(null);

    try {
      const chat = chats.find((c) => c.id === chatId);
      if (!chat) throw new Error("Chat not found");

      // Get versions for this chat
      const versions = chat.canvasData ? [chat.canvasData] : [];
      if (versions.length < 2) {
        toastStore.add({ text: "Precisa de pelo menos duas versões para comparar", tone: "neutral", duration: 4000 });
        return;
      }

      // Find versions to compare (most recent and one before)
      const recentVersion = findVersion(versions, versions[versions.length - 1].id);
      const olderVersion = findVersion(versions, recentVersion?.id || "");
      if (!olderVersion) {
        toastStore.add({ text: "Não há versão anterior para comparar", tone: "neutral", duration: 4000 });
        return;
      }

      // Compare content
      const parts = diffLines(
        recentVersion.content,
        olderVersion.content
      );

      const summary = summarizeDiff(parts);
      setComparisonResult({
        recent: recentVersion,
        older: olderVersion,
        diff: parts,
        summary,
        visualPreview: parts.slice(0, MAX_VISUAL_DIFF_LINES),
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRestore = useCallback(
    (versionId) => {
      setLoading(true);
      setError(null);

      try {
        const chat = chats.find((c) => c.id === chatId);
        if (!chat) throw new Error("Chat not found");

        const version = findVersion(chat.canvasData || [], versionId);
        if (!version) throw new Error("Version not found");

        // Restore version
        const newCanvasData = {
          ...chat.canvasData,
          title: version.title,
          content: version.content,
          mode: version.mode,
          isResearchArtifact: version.isResearchArtifact,
          sources: version.sources,
        };

        // Update chat
        const newChats = [...chat];
        const chatIndex = newChats.findIndex((c) => c.id === chatId);
        if (chatIndex !== -1) {
          newChats[chatIndex] = {
            ...newChats[chatIndex],
            canvasData: newCanvasData,
            updatedAt: Date.now(),
          };
        }

        // Save updated chats
        localStorage.setItem("chats", JSON.stringify(newChats));

        // Notify user
        toastStore.add({ text: "Versão restaurada com sucesso", tone: "success", duration: 3800 });
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [chatId, chats]
  );

  return (
    <div className="p-4 bg-white rounded-lg shadow-sm">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-semibold text-gray-800">
          Comparar Versões
        </h2>
        <button
          onClick={handleCompare}
          disabled={loading || selectedVersion === null || !chatId}
          className="px-3 py-1 bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:opacity-50"
        >
          {loading ? "Carregando..." : "Comparar"}
        </button>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md">
          <strong>Erro:</strong> {error}
        </div>
      )}

      {selectedVersion !== null && (
        <div className="mb-4 p-3 bg-gray-50 border border-gray-200 rounded-md">
          <h3 className="font-medium text-gray-700 mb-2">Versão selecionada:</h3>
          <p className="text-sm text-gray-600">
            ID: {selectedVersion.id}<br />
            Data: {new Date(selectedVersion.createdAt).toLocaleString()}
          </p>
        </div>
      )}

      <div className="mt-6">
        <button
          onClick={handleRestore}
          disabled={loading || selectedVersion === null || !chatId}
          className="px-3 py-1 bg-green-500 text-white rounded-md hover:bg-green-600 disabled:opacity-50"
        >
          {loading ? "Restaurando..." : "Restaurar"}
        </button>
      </div>

      {loading && (
        <div className="mt-4 p-3 bg-gray-50 border border-gray-200 rounded-md">
          <p className="text-sm text-gray-600">Carregando dados...</p>
        </div>
      )}

      {error && (
        <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-md">
          <strong>Erro:</strong> {error}
        </div>
      )}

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
import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import { columnFill } from "../services/columnFill";
import { toast } from "react-hot-toast";

const ColumnFillPanel = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [rule, setRule] = useState("");
  const [columnIndex, setColumnIndex] = useState(1); // Default to column B
  const [columnName, setColumnName] = useState("");
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedChatId, setSelectedChatId] = useState(null);

  // Get the active chat ID
  const getActiveChatId = () => {
    // In a real implementation, this would get the current chat ID
    // For now, we'll use a placeholder
    return "current-chat";
  };

  const handleOpen = () => {
    setIsOpen(true);
    setRule("");
    setColumnIndex(1);
    setColumnName("");
    setStatus(null);
    setError(null);
  };

  const handleClose = () => {
    setIsOpen(false);
    setRule("");
    setColumnIndex(1);
    setColumnName("");
    setStatus(null);
    setError(null);
  };

  const handleRuleChange = (e) => {
    setRule(e.target.value);
  };

  const handleColumnIndexChange = (e) => {
    setColumnIndex(parseInt(e.target.value, 10) || 1);
  };

  const handleColumnNameChange = (e) => {
    setColumnName(e.target.value);
  };

  const handleFillColumn = async () => {
    if (!rule.trim()) {
      setError("Por favor, informe a regra para preencher a coluna");
      return;
    }

    setLoading(true);
    setError(null);
    setStatus(null);

    try {
      const chatId = getActiveChatId();
      setSelectedChatId(chatId);

      // Create plan
      const plan = columnFill.createPlan(rule);
      
      // Get the spreadsheet content (this would be fetched from the Canvas)
      const spreadsheetContent = "Sample spreadsheet content\n| ID | Name | Value |"; // Placeholder
      
      // Evaluate each row (in a real implementation, this would iterate through actual rows)
      const values = [];
      for (let i = 0; i < 5; i++) { // Simulate 5 rows
        const rowValue = `Item ${i + 1}`;
        const evaluation = await columnFill.evaluateCell({
          state: rowValue,
          plan,
          signal: undefined,
        });
        
        values.push(evaluation);
      }

      // Apply the new column
      const updatedContent = columnFill.applyColumn(
        spreadsheetContent, 
        columnIndex - 1, // Convert to 0-based index
        columnName,
        values
      );

      setStatus("Coluna preenchida com sucesso!");
      // In a real implementation, we would update the spreadsheet content
      console.log("Updated content:", updatedContent);
      
    } catch (err) {
      setError(err.message || "Falha ao preencher a coluna");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-white rounded-lg shadow-xl p-4 max-w-md w-full min-h-screen">
      <div className="bg-white rounded-lg shadow-md p-6 w-full">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-semibold">Preencher Coluna</h2>
          <button 
            onClick={handleClose} 
            className="text-gray-500 hover:text-gray-700"
          >
            ×
          </button>
        </div>

        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Regra (ex: "Urgência: Baixa/Média/Alta/Crítica")
          </label>
          <textarea
            value={rule}
            onChange={handleRuleChange}
            className="w-full h-24 border border-gray-300 rounded-md p-2 resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="Digite a regra aqui..."
          />
        </div>

        <div className="mb-4">
          <div className="flex items-center mb-2">
            <span className="text-sm text-gray-700 mr-2">
              Coluna:
            </span>
            <select
              value={columnIndex}
              onChange={handleColumnIndexChange}
              className="border border-gray-300 rounded-md px-3 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {[1, 2, 3, 4, 5, 6].map(idx => (
                <option key={idx} value={idx}>
                  Coluna {idx}
                </option>
              ))}
            </select>
          </div>
          <input
            value={columnName}
            onChange={handleColumnNameChange}
            placeholder="Nome da coluna (opcional)"
            className="w-full mt-1 block border border-gray-300 rounded-md p-2"
          />
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md">
            <strong>Erro:</strong> {error}
          </div>
        )}

        {status && (
          <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-md">
            <strong>{status}</strong>
          </div>
        )}

        <div className="flex justify-end mt-4">
          <button
            onClick={handleClose}
            className="px-4 py-2 bg-gray-300 text-gray-700 rounded-md hover:bg-gray-400 disabled:opacity-50"
            disabled={loading}
          >
            {loading ? "Processando..." : "Cancelar"}
          </button>
          <button
            onClick={handleFillColumn}
            className="px-4 py-2 ml-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:opacity-50"
            disabled={!rule.trim() || loading}
          >
            {loading ? "Preenchendo..." : "Preencher Coluna"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ColumnFillPanel;
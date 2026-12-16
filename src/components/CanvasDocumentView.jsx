import React, {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  Archive,
  ArchiveRestore,
  ArrowUp,
  ArrowUpDown,
  ArrowDown,
  BookOpen,
  Bot,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Globe,
  History,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Mail,
  Maximize2,
  MessageSquare,
  Mic,
  PenLine,
  Plug,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Sheet,
  ShieldAlert,
  Sparkles,
  Square,
  Table2,
  Telescope,
  Trash2,
  Volume2,
  VolumeX,
  Wand2,
  X,
  Bell,
} from "lucide-react";
import CanvasComparePanel from "./CanvasComparePanel";

const CanvasDocumentView = ({
  canvasChatId,
  canvasData,
  canvasTab,
  isPureTextCanvas,
  isSpreadsheetCanvas,
  spreadsheetEditable,
  onUpdateCanvasData,
}) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [loadingTts, setLoadingTts] = useState("");
  const [speakingId, setSpeakingId] = useState(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [editingCanvasMsgId, setEditingCanvasMsgId] = useState(null);
  const [editingCanvasDraft, setEditingCanvasDraft] = useState("");

  // Handle canvas data updates
  const handleCanvasUpdate = useCallback(
    (patch) => {
      onUpdateCanvasData(patch, canvasChatId);
    },
    [onUpdateCanvasData, canvasChatId]
  );

  // Handle quick actions
  const handleRunCanvasQuickAction = useCallback(
    async (actionItem) => {
      setQuickActionsOpen(false);
      setIsGenerating(true);
      
      try {
        if (actionItem.id === "grammar") {
          // Simplified example - in real implementation, this would call the structured action
          const result = await callGeminiStructuredCanvasAction({
            title: "Revisão de Gramática",
            content: canvasData.content,
            actionInstruction: "Revise ortografia, gramática, pontuação e fluidez editorial mantendo o estilo original do autor.",
            signal: undefined,
          });
          
          // Update canvas data with result
          setIsGenerating(false);
          if (result) {
            onUpdateCanvasData({
              content: result.content,
              summaryOfChanges: result.summaryOfChanges,
            }, canvasChatId);
          }
        }
        // Add other quick actions as needed
      } catch (err) {
        setIsGenerating(false);
        console.error("Error in quick action:", err);
      }
    },
    [onUpdateCanvasData, canvasData, canvasChatId]
  );

  // Handle speaking functionality
  const handleSpeakText = useCallback(
    (id, text) => {
      setSpeakingId(id);
      setLoadingTts(id);
      
      // In real implementation, this would use a TTS service
      setTimeout(() => {
        setSpeakingId(null);
        setLoadingTts("");
      }, 3000);
    },
    []
  );

  // Handle history
  const handleToggleHistory = () => {
    setHistoryOpen(!historyOpen);
  };

  // Handle spreadsheet view
  const handleToggleSheet = () => {
    onUpdateCanvasView("sheet");
  };

  // Handle markdown view
  const handleToggleMarkdown = () => {
    onUpdateCanvasView("markdown");
  };

  return (
    <Suspense fallback={<div className="p-4">Carregando...</div>}>
      <div className="p-4 bg-white rounded-lg shadow-sm">
        {/* Header with tabs */}
        <div className="flex justify-between items-center mb-4">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCanvasTab("preview")}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 font-medium transition-colors",
                canvasTab === "preview" ? "bg-white text-neutral-900 shadow-xs" : "text-neutral-500 hover:text-neutral-900"
              )}
            >
              <Eye className="size-3.5" />
              Preview
            </button>
            <button
              onClick={() => setCanvasTab("editor")}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 font-medium transition-colors",
                canvasTab === "editor" ? "bg-white text-neutral-900 shadow-xs" : "text-neutral-500 hover:text-neutral-900"
              )}
            >
              <PenLine className="size-3.5" />
              Editor
            </button>
          </div>

          {/* Quick actions button */}
          <button
            onClick={() => setQuickActionsOpen((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900 disabled:opacity-50"
          >
            {isApplyingQuickAction ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Wand2 className="size-3.5" />
            )}
            <span className="hidden sm:inline">Ações rápidas</span>
          </button>
        </div>

        {/* Main content area */}
        <div
          className={cn(
            "min-h-0 flex-1",
            isSpreadsheetCanvas ? "w-full overflow-hidden p-0" : "overflow-y-auto px-4 py-8 sm:px-8 sm:py-12"
          )}
          style={{ contain: "content" }}
        >
          {isSpreadsheetCanvas ? (
            <CanvasSpreadsheetView
              canvasChatId={canvasChatId}
              canvasData={canvasData}
              isSpreadsheetCanvas={isSpreadsheetCanvas}
              spreadsheetEditable={spreadsheetEditable}
              onUpdateCanvasData={handleCanvasUpdate}
            />
          ) : (
            <CanvasDocumentViewContent
              canvasChatId={canvasChatId}
              canvasData={canvasData}
              canvasTab={canvasTab}
              isPureTextCanvas={isPureTextCanvas}
              onUpdateCanvasData={handleCanvasUpdate}
              isGenerating={isGenerating}
              setIsGenerating={setIsGenerating}
              loadingTts={loadingTts}
              speakingId={speakingId}
              historyOpen={historyOpen}
              setHistoryOpen={setHistoryOpen}
              quickActionsOpen={quickActionsOpen}
              setQuickActionsOpen={setQuickActionsOpen}
              editingCanvasMsgId={editingCanvasMsgId}
              setEditingCanvasMsgId={setEditingCanvasMsgId}
              editingCanvasDraft={editingCanvasDraft}
              setEditingCanvasDraft={setEditingCanvasDraft}
            />
          )}
        </div>

        {/* Canvas Compare Panel - only visible in preview mode */}
        {canvasTab === "preview" && (
          <CanvasComparePanel
            chatId={canvasChatId}
            onToggleHistory={handleToggleHistory}
          />
        )}

        {/* Quick actions menu */}
        {quickActionsOpen && (
          <div className="fixed inset-0 z-30 flex items-center justify-center bg-white border-b border-gray-200">
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.97 }}
              transition={{ duration: 0.15 }}
              className="p-4 w-full max-w-3xl"
            >
              <h3 className="text-lg font-semibold mb-3">Ações Rápidas</h3>
              <div className="flex flex-col gap-2">
                {CANVAS_QUICK_ACTIONS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleRunCanvasQuickAction(item)}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
                  >
                    <Sparkles className="size-3.5 shrink-0 text-neutral-400" />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
              <button
                onClick={() => setQuickActionsOpen(false)}
                className="mt-3 px-3 py-1 bg-gray-300 text-gray-700 rounded-md hover:bg-gray-400"
              >
                Fechar
              </button>
            </motion.div>
          </div>
        )}
      </div>
    </Suspense>
  );
};

export { CanvasDocumentView };
export default CanvasDocumentView;
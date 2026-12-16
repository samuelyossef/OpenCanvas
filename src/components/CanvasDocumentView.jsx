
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
  CheckCircle2,
  AlertTriangle,
  Info,
  CheckCheck,
} from "lucide-react";

import { FormattedText } from "./ui";
import { SourcesList } from "./SourcesList";

import CanvasRichDocument from "./CanvasRichDocument";
const CanvasSpreadsheetView = lazy(() => import("./CanvasSpreadsheetView"));
const CanvasWorkbookView = lazy(() => import("./CanvasWorkbookView"));

export const CanvasDocumentView = memo(function CanvasDocumentView({
  canvasChatId,
  canvasData,
  canvasTab,
  isPureTextCanvas,
  isSpreadsheetCanvas,
  spreadsheetEditable,
  onUpdateCanvasData,
}) {
  if (canvasData?.mode === "image" && canvasData?.imageUrl) {
    return (
      <div className="mx-auto flex max-w-4xl flex-col items-center">
        <div className="w-full overflow-hidden border border-neutral-200 bg-neutral-50">
          <img
            src={canvasData.imageUrl}
            alt={canvasData.title || "Imagem no Canvas"}
            className="max-h-[72dvh] w-full rounded-none bg-white object-contain"
          />
        </div>
        {canvasData.title && (
          <p className="mt-3 text-center text-xs text-neutral-500">{canvasData.title}</p>
        )}
      </div>
    );
  }

  if (canvasData?.mode === "workbook" && canvasData?.workbookId) {
    return (
      <div className="h-full min-h-0 w-full">
        <Suspense
          fallback={
            <div className="grid h-full place-items-center text-sm text-neutral-400">
              Carregando planilha…
            </div>
          }
        >
          <CanvasWorkbookView
            workbookId={canvasData.workbookId}
            workbookName={canvasData.workbookName || ""}
            title={canvasData.title || "Planilha"}
            readOnly={Boolean(canvasData.workbookReadOnly)}
          />
        </Suspense>
      </div>
    );
  }

  if (isSpreadsheetCanvas) {
    return (
      <div className="h-full min-h-0 w-full">
        <Suspense
          fallback={
            <div className="grid h-full place-items-center text-sm text-neutral-400">
              Carregando planilha…
            </div>
          }
        >
          <CanvasSpreadsheetView
            key={spreadsheetEditable ? "editor" : "preview"}
            canvasId={canvasChatId}
            content={canvasData?.content || ""}
            title={canvasData?.title || "Planilha"}
            editable={spreadsheetEditable}
            onContentChange={(content, chatId) =>
              onUpdateCanvasData({ content }, chatId)
            }
          />
        </Suspense>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[740px]">
      {canvasTab === "editor" ? (
        <div className="space-y-4">
          <input
            type="text"
            value={canvasData?.title || ""}
            onChange={(e) => onUpdateCanvasData({ title: e.target.value })}
            placeholder="Título do documento…"
            className="w-full bg-transparent text-2xl font-semibold tracking-tight text-neutral-900 placeholder-neutral-300 outline-none sm:text-3xl"
          />
          <textarea
            value={canvasData?.content || ""}
            onChange={(e) => onUpdateCanvasData({ content: e.target.value })}
            placeholder="Comece a escrever seu documento aqui ou use o chat flutuante para pedir revisões à IA…"
            className="min-h-[62dvh] w-full resize-none bg-transparent text-[15px] leading-relaxed text-neutral-800 placeholder-neutral-300 outline-none"
          />
        </div>
      ) : (
        <article className="space-y-5">
          {canvasData?.title && (
            <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 sm:text-3xl">
              {canvasData.title}
            </h1>
          )}

          {canvasData?.content ? (
            <CanvasRichDocument
              content={canvasData.content}
              onContentChange={(content) => onUpdateCanvasData({ content }, canvasChatId)}
            />
          ) : (
            <p className="py-12 text-center text-sm text-neutral-400">
              {isPureTextCanvas
                ? "Nenhum conteúdo neste documento ainda. Alterne para Editor ou peça ao assistente no canto inferior."
                : "Nenhum conteúdo gerado ainda."}
            </p>
          )}

          {canvasData?.sources?.length > 0 && (
            <div className="border-t border-neutral-100 pt-4">
              <SourcesList sources={canvasData.sources} title="Fontes consultadas" />
            </div>
          )}
        </article>
      )}
    </div>
  );
});

/** Página dedicada de Configurações (Agentes & Skills, Google Workspace MCP e Geral) */

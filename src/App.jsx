
import { t } from "./i18n";
import { useLanguage } from "./i18n/useLanguage.js";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Archive, ArchiveRestore, Copy, Download, Edit3, Eye, FileText, History, Loader2, MessageSquare, PenLine, Plus, Search, Settings, Sparkles, Square, Table2, Trash2, Volume2, VolumeX, Wand2, X, FileSearch,
  GitCompare, Bell, CheckCheck } from "lucide-react";

import { AIComposer } from "./components/AIComposer";
import { CanvasDocumentView } from "./components/CanvasDocumentView";
import OriginalDocumentPanel from "./components/OriginalDocumentPanel.jsx";
import { ChatMessageBubble } from "./components/ChatMessageBubble";
import CanvasComparePanel from "./components/CanvasComparePanel";
import { saveCanvasVersion } from "./lib/canvasVersions";
import { SettingsView } from "./components/SettingsView";
import { CanvasChatAnswer } from "./components/CanvasChatAnswer";
import { getOcrPages, getOcrSources } from "./services/ocr/ocrAttachments.js";
import { documentSourcesFor, extractDocumentForCanvas, findDocumentPassages, forgetAttachedDocument, hasPdfFiles, indexTextAttachments, loadAttachedCanvasDocument, prepareAttachedDocument, rememberAttachedFiles, rememberOcrLines } from "./services/canvasExtraction.js";
import { recentDocumentKeys } from "./lib/ragDocuments.js";
import { attachmentDocumentKey } from "./lib/attachmentView.js";
import { DOCUMENT_CITATION_RULE, DOCUMENT_SUMMARY_REQUEST, combineExtractedDocuments, isCanvasDocumentFile, isIndexableTextFile } from "./lib/canvasDocumentText.js";
import { languageForReply } from "./lib/messageLanguage.js";
import { mergeDocumentPages, validateDocumentCitations } from "./lib/citations.js";
import { loadDocumentIndexByKey, loadOrBuildDocumentIndex } from "./services/ragIndexStore";
import { documentSetKey } from "./lib/ragDocuments.js";
import { versionsBeforeReplace } from "./lib/canvasVersions";
import ExtractFieldsPanel from "./components/ExtractFieldsPanel.jsx";
import { ToolCallsSection } from "./components/ToolCallsSection";
import { agentStepToEntry, finishResearchSteps } from "./lib/researchSteps";
import { makeCoverageCheck } from "./services/deepResearchCoverage";
import { prepareChatMemory } from "./lib/conversationMemory";
import { mergeChatIntoCanvas } from "./lib/canvasHandoff";
import { summarizeConversation } from "./services/conversationSummary";
import { rewriteDocumentQuestion } from "./services/documentQuery";
import { passagesAnswerAlone, rankPassages } from "./services/passageRanking";
import { checkCitations } from "./services/citationChecking";
import { CANVAS_QUICK_ACTIONS, GEMINI_CONTENT_RULES, STORAGE_KEYS } from "./config/constants";
import { ToastContainer, ToastToneIcon, soundEngine, toastStore, useToasts } from "./lib/notifications";
import { NotificationsPage } from "./components/NotificationsPage.jsx";
import { formatNotificationTime, loadNotificationHistory, markOneRead, pushNotification, saveNotificationHistory } from "./lib/notificationHistory.js";
import {
  notApplicableNotifications,
  NOTIFICATION_CATEGORIES,
  defaultCategoryFor,
  loadNotificationPrefs,
  saveNotificationPrefs,
  shouldSendBrowserNotification,
  shouldShowInApp,
} from "./lib/notificationPrefs";
import { getDefaultChatModel, getDefaultImageModel, isDecisionsEnabled } from "./config/modelPrefs";
import { cn, createEmptyChat, extractDocumentTitle, getFileDescriptor, isDocumentWorthy, needsRouting, sanitizeChatsForStorage } from "./lib/utils";
import { buildTabularPreview } from "./lib/dataParsers.js";
import { shouldGenerateImage } from "./lib/intentRouting.js";
import { allowsChartInChat, CHART_NOT_ALLOWED_RULE } from "./lib/chartIntent.js";
import { isToolUseStep, needsTask } from "./lib/requestMode.js";
import { hasCanvasChart, hasCanvasTables } from "./lib/canvasSpreadsheet";
import { isBrokenCanvasReply, parseCanvasReply } from "./lib/canvasTurn";
import { CANVAS_CLARIFY_RULE, isVagueEdit } from "./lib/canvasClarify";
import "./lib/fileExtraction";
import {
  WORKBOOK_MIME_TYPE,
  contentFromWorkbookBytes,
  isWorkbookFile,
  sheetCountOf,
  summarizeWorkbook,
  toXlsxBytes,
  workbookExportName,
  workbookTitleFromName,
} from "./lib/canvasWorkbook";
import { downloadWorkbookBytes, getWorkbookBytes, saveWorkbookBytes } from "./lib/workbookStore";
import { PREVIOUS_SUFFIX, applyWorkbookEdit, parseWorkbookReply, workbookSystemPrompt, workbookToEditableJson } from "./lib/workbookEdit";
import { withFormulaValuesSafe } from "./lib/formulaCache";

import { chatSkillContext, workbookChatRule } from "./lib/chatSkillContext";
import { AGENT_SKILLS, DEFAULT_AGENTS_MD, NO_AGENT_SKILLS, resolveChatSkillId } from "./config/agents";
import { askVagueEdit, callGeminiDecisionsAPI, callGeminiStructuredCanvasAction, callGeminiTTSAPI, callGeminiTextAPI, callNanoBananaImageAPI, generateImageWithOpenRouter } from "./services/gemini";
import { appChatTools, runConfirmedAppAction } from "./services/composioApps";
import { createTask, serverAvailable, shouldUseAgent, taskState } from "./services/agentTasks.js";
import { useChatAgent } from "./components/useChatAgent";
import { GeminiBusyError, GeminiQuotaError } from "./services/geminiQuota";
import { getOpenRouterApiKey } from "./config/apiKey";
import { getFunctionPrefs } from "./config/openrouterPrefs";
import { readComposioReturn } from "./lib/composioReturn";

// ============================================================================
// 7. COMPONENTE RAIZ DA APLICAÇÃO (App)
// ============================================================================

/** Keys of the stored documents a chat refers to (its Canvas and its attached files). */
function chatDocumentKeys(chat) {
  return [chat?.canvasData?.documentKey, ...(chat?.messages || []).map((m) => m.documentKey)].filter(Boolean);
}

export function App() {
  useLanguage();
  // --------------------------------------------------------------------------
  // Estados Principais de Conversas, Canvas, Configurações e Agentes
  // --------------------------------------------------------------------------
  const [chats, setChats] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.chats) || "null");
      if (Array.isArray(saved) && saved.length > 0) return saved;
    } catch {
      // ignore localStorage read error
    }
    return [createEmptyChat("chat-default", "Nova conversa")];
  });

  const [activeChatId, setActiveChatId] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.chats) || "null");
      if (Array.isArray(saved) && saved.length > 0) return saved[0].id;
    } catch {
      // ignore error
    }
    return "chat-default";
  });

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyTab, setHistoryTab] = useState("active");
  const [historySearch, setHistorySearch] = useState("");
  const [editingChatId, setEditingChatId] = useState(null);
  const [editingTitleValue, setEditingTitleValue] = useState("");

  const [canvasOpen, setCanvasOpen] = useState(false);
  // The original PDF shown beside the chat or the Canvas: { chatId, documentKey, fileName, page, quote, claim }.
  const [originalTarget, setOriginalTarget] = useState(null);
  const [canvasTab, setCanvasTab] = useState("preview");
  const [canvasEditorView, setCanvasEditorView] = useState("sheet");
  const [canvasChatOpen, setCanvasChatOpen] = useState(false);
  const [canvasWidgetPos, setCanvasWidgetPos] = useState(null);
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  // Chat that will receive the fields extracted from documents; null while the panel is closed.
  const [extractChatId, setExtractChatId] = useState(null);
  const [isApplyingQuickAction, setIsApplyingQuickAction] = useState(false);
  const [editingCanvasMsgId, setEditingCanvasMsgId] = useState(null);
  const [editingCanvasDraft, setEditingCanvasDraft] = useState("");

  const [settingsPageOpen, setSettingsPageOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState("agents-skills");

  // Volta da autorização de um app no Composio: abre Configurações > Apps, onde o painel mostra o resultado.
  useEffect(() => {
    if (!readComposioReturn(window.location.href)) return;
    setSettingsSection("apps");
    setSettingsPageOpen(true);
  }, []);

  const [agentsMd, setAgentsMd] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.agentsMd) || DEFAULT_AGENTS_MD;
    } catch {
      return DEFAULT_AGENTS_MD;
    }
  });

  const [enabledSkills, setEnabledSkills] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.skillsConfig) || "null");
      if (saved && typeof saved === "object") return saved;
    } catch {
      // ignore error
    }
    return {
      gemini_dev_expert: true,
      research_agent: true,
      data_analyst: true,
      editorial_writer: true,
    };
  });

  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.soundEnabled);
      if (raw !== null) return raw === "true";
    } catch {
      // ignore error
    }
    return true;
  });

  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState(() => loadNotificationHistory(window.localStorage));
  const [notificationsPageOpen, setNotificationsPageOpen] = useState(false);
  const [notificationFilter, setNotificationFilter] = useState("all");
  const [notificationPrefs, setNotificationPrefs] = useState(() => loadNotificationPrefs(window.localStorage));
  const [notificationPrefsOpen, setNotificationPrefsOpen] = useState(false);
  const [browserNotifPermission, setBrowserNotifPermission] = useState(() =>
    typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported"
  );

  const [isGenerating, setIsGenerating] = useState(false);
  const [isCanvasGenerating, setIsCanvasGenerating] = useState(false);
  const [agentLiveStatus, setAgentLiveStatus] = useState("");
  // Steps of the research run in progress, shown live in the chat until the answer is saved.
  const [liveResearchSteps, setLiveResearchSteps] = useState([]);
  const [speakingId, setSpeakingId] = useState(null);
  const [loadingTtsId, setLoadingTtsId] = useState(null);

  const toast = useToasts();
  const abortControllerRef = useRef(null);
  const canvasAbortControllerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const canvasChatEndRef = useRef(null);
  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);

  const dragStateRef = useRef({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });
  const fabDraggedRef = useRef(false);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) || chats[0] || createEmptyChat(),
    [chats, activeChatId]
  );

  const latestChatRef = useRef(activeChat);
  latestChatRef.current = activeChat;

  const latestAgentStateRef = useRef({ agentsMd, enabledSkills });
  latestAgentStateRef.current = { agentsMd, enabledSkills };

  // Static base prompt memoized before the callbacks that use it
  const staticAgentSystemPrompt = useMemo(
    () => `${GEMINI_CONTENT_RULES}\n\n${agentsMd}`,
    [agentsMd]
  );

  // --------------------------------------------------------------------------
  // Efeitos de Sincronização, Persistência e Limpeza
  // --------------------------------------------------------------------------
  useEffect(() => {
    soundEngine.enabled = soundEnabled;
    try {
      localStorage.setItem(STORAGE_KEYS.soundEnabled, String(soundEnabled));
    } catch {
      // ignore error
    }
  }, [soundEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.chats, JSON.stringify(sanitizeChatsForStorage(chats)));
    } catch {
      // ignore quota error
    }
  }, [chats]);

  // The removed Google Workspace integration saved an OAuth token here: erase it.
  useEffect(() => {
    try {
      localStorage.removeItem("espaco_branco_google_mcp_v1");
      localStorage.removeItem("espaco_branco_google_mcp_cfg_v1");
    } catch {
      // ignore error
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.agentsMd, agentsMd);
    } catch {
      // ignore error
    }
  }, [agentsMd]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.skillsConfig, JSON.stringify(enabledSkills));
    } catch {
      // ignore error
    }
  }, [enabledSkills]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeChat?.messages?.length, isGenerating]);

  useEffect(() => {
    canvasChatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeChat?.canvasMessages?.length, isCanvasGenerating, canvasChatOpen]);

  useEffect(() => {
    setCanvasEditorView("sheet");
  }, [activeChatId]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      canvasAbortControllerRef.current?.abort();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
    };
  }, []);

  // --------------------------------------------------------------------------
  // Notificações, Cópia, Áudio TTS
  // --------------------------------------------------------------------------
  useEffect(() => {
    saveNotificationPrefs(window.localStorage, notificationPrefs);
  }, [notificationPrefs]);

  useEffect(() => {
    saveNotificationHistory(window.localStorage, notifications);
  }, [notifications]);

  const addNotification = useCallback(
    (title, detail = "", type = "message", actionTarget = null, category = null, actions = null) => {
      const cat = category || defaultCategoryFor(type);
      const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
      const permission =
        typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported";

      if (shouldShowInApp(notificationPrefs, cat)) {
        setNotifications((prev) =>
          pushNotification(prev, {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            title,
            detail,
            at: Date.now(),
            type,
            category: cat,
            unread: true,
            actionTarget,
            actions,
          })
        );
        soundEngine.play("notify");
        const toastBody = detail ? `${title} · ${detail}` : title;
        if (type === "success") toast.success(toastBody);
        else if (type === "warning") toast.warning(toastBody);
        else if (type === "error") toast.error(toastBody);
        else toast.message(toastBody);
      }

      // System notice only when the tab is hidden, permission is granted, and the category is on. Nothing leaves the browser.
      if (shouldSendBrowserNotification({ prefs: notificationPrefs, category: cat, hidden, permission })) {
        try {
          const sysNotice = new Notification(title, { body: detail || undefined, tag: cat, silent: true });
          sysNotice.onclick = () => {
            window.focus();
            sysNotice.close();
          };
        } catch {
          // alguns navegadores bloqueiam Notification fora de contexto seguro
        }
      }
    },
    [toast, notificationPrefs]
  );

  const toggleNotificationPref = useCallback((group, id) => {
    setNotificationPrefs((prev) => ({ ...prev, [group]: { ...prev[group], [id]: !prev[group][id] } }));
  }, []);

  const requestBrowserNotifications = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      setBrowserNotifPermission(await Notification.requestPermission());
    } catch {
      // permissão indisponível neste contexto
    }
  }, []);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => n.unread).length,
    [notifications]
  );

  const filteredNotifications = useMemo(() => {
    if (notificationFilter === "success") {
      return notifications.filter((n) => n.type === "success");
    }
    if (notificationFilter === "alerts") {
      return notifications.filter((n) => n.type === "warning" || n.type === "error");
    }
    return notifications;
  }, [notifications, notificationFilter]);

  const handleMarkAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  }, []);

  const handleClearNotifications = useCallback(() => {
    setNotifications([]);
    toast.message(t("app.notif.cleared"));
  }, [toast]);

  const handleNotificationSelect = useCallback((item) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === item.id ? { ...n, unread: false } : n))
    );
    if (item.actionTarget === "canvas") {
      setSettingsPageOpen(false);
      setCanvasOpen(true);
      setNotificationsOpen(false);
      setNotificationsPageOpen(false);
    }
  }, []);

  const handleRunNotificationAction = useCallback((item, action) => {
    setNotifications((prev) =>
      markOneRead(prev.map((n) => (n.id === item.id ? { ...n, actions: null } : n)), item.id)
    );
    action.run();
  }, []);

  const handleCopyText = useCallback(
    (text) => {
      if (!text) return;
      navigator.clipboard?.writeText(text);
    },
    []
  );

  const handleCopyCanvasDocument = useCallback(() => {
    const canvas = latestChatRef.current?.canvasData;
    const body = canvas?.content || "";
    if (!body.trim()) return;
    handleCopyText(canvas.title ? `# ${canvas.title}\n\n${body}` : body);
  }, [handleCopyText]);

  const handleStopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setSpeakingId(null);
    setLoadingTtsId(null);
  }, []);

  const handleSpeakText = useCallback(
    async (id, text) => {
      if (speakingId === id) {
        handleStopAudio();
        return;
      }
      handleStopAudio();
      setLoadingTtsId(id);
      try {
        const objectUrl = await callGeminiTTSAPI({ text });
        if (audioUrlRef.current && audioUrlRef.current !== objectUrl) {
          URL.revokeObjectURL(audioUrlRef.current);
        }
        audioUrlRef.current = objectUrl;
        const audio = new Audio(objectUrl);
        audioRef.current = audio;
        setLoadingTtsId(null);
        setSpeakingId(id);
        audio.onended = () => handleStopAudio();
        audio.onerror = () => handleStopAudio();
        await audio.play();
      } catch (err) {
        handleStopAudio();
        addNotification(t("app.notif.voiceErrorTitle"), err?.message || t("app.notif.audioFailed"), "error");
      }
    },
    [speakingId, handleStopAudio, addNotification]
  );

  // --------------------------------------------------------------------------
  // Gerenciamento de Conversas e Histórico
  // --------------------------------------------------------------------------
  const updateChatById = useCallback((chatId, updater) => {
    setChats((prev) =>
      prev.map((c) => {
        if (c.id !== chatId) return c;
        const next = typeof updater === "function" ? updater(c) : { ...c, ...updater };
        return { ...next, updatedAt: Date.now() };
      })
    );
  }, []);

  const handleAgentAction = useChatAgent(chats, updateChatById, addNotification);

  const createNewChat = useCallback(() => {
    soundEngine.play("tap");
    const newChat = createEmptyChat(`chat-${Date.now()}`, "Nova conversa");
    setChats((prev) => [newChat, ...prev]);
    setActiveChatId(newChat.id);
    setCanvasOpen(false);
    setCanvasChatOpen(false);
    setSettingsPageOpen(false);
    setHistoryOpen(false);
  }, []);

  const handleRenameChat = useCallback(
    (chatId, newTitle) => {
      const trimmed = (newTitle || "").trim();
      setEditingChatId(null);
      if (!trimmed) return;
      updateChatById(chatId, { title: trimmed });
      addNotification("Conversa renomeada", trimmed, "success");
    },
    [updateChatById, addNotification]
  );

  const handleToggleArchiveChat = useCallback(
    (chatId) => {
      const target = chats.find((c) => c.id === chatId);
      if (!target) return;
      const nextArchived = !target.archived;
      updateChatById(chatId, { archived: nextArchived });
      toast.message({
        text: nextArchived ? "Conversa arquivada" : "Conversa restaurada",
        onUndoAction: () => updateChatById(chatId, { archived: !nextArchived }),
      });
    },
    [chats, updateChatById, toast]
  );

  const handleDeleteChat = useCallback(
    (chatId) => {
      const idx = chats.findIndex((c) => c.id === chatId);
      if (idx === -1) return;
      const backupChat = chats[idx];
      const remaining = chats.filter((c) => c.id !== chatId);
      // The stored PDFs and Canvas text of this chat go with it, unless another chat still uses them.
      const stillUsed = new Set(remaining.flatMap(chatDocumentKeys));
      for (const key of new Set(chatDocumentKeys(backupChat))) {
        if (!stillUsed.has(key)) forgetAttachedDocument(key).catch(() => {});
      }

      if (remaining.length === 0) {
        const fresh = createEmptyChat(`chat-${Date.now()}`, "Nova conversa");
        setChats([fresh]);
        setActiveChatId(fresh.id);
      } else {
        setChats(remaining);
        if (activeChatId === chatId) {
          setActiveChatId(remaining[0].id);
        }
      }

      toast.message({
        text: t("app.chatDeleted"),
        onUndoAction: () => {
          setChats((prev) => {
            const copy = [...prev];
            copy.splice(Math.min(idx, copy.length), 0, backupChat);
            return copy;
          });
          setActiveChatId(backupChat.id);
        },
      });
    },
    [chats, activeChatId, toast]
  );

  // --------------------------------------------------------------------------
  // Canvas, Ações Rápidas e Exportação de Documentos / Agentes
  // --------------------------------------------------------------------------
  // The table of extracted fields replaces the Canvas; what was there stays as a version.
  const handleApplyExtraction = useCallback(
    (extracted) => {
      updateChatById(extractChatId, (prev) => ({
        ...prev,
        canvasData: {
          ...(prev.canvasData || {}),
          ...extracted,
          title: t("extract.canvasTitle"),
          mode: "text",
          isResearchArtifact: false,
          sources: [],
          ocrSources: [],
          imageUrl: null,
          imageBase64: null,
          imageMimeType: null,
          versions: versionsBeforeReplace(prev.canvasData, extracted.content),
        },
      }));
      setExtractChatId(null);
      setCanvasTab("preview");
      setCanvasOpen(true);
    },
    [extractChatId, updateChatById]
  );

  const handleUpdateCanvasData = useCallback(
    (patch, chatId) => {
      const currentChatId = chatId || latestChatRef.current.id;
      updateChatById(currentChatId, (prev) => ({
        ...prev,
        canvasData: {
          ...(prev.canvasData || {}),
          ...patch,
        },
      }));
    },
    [updateChatById]
  );

  // Creates a version only when the user asks for it. Returns false when there is nothing new to save.
  const handleSaveCanvasVersion = useCallback(
    (chatId) => {
      const currentChatId = chatId || latestChatRef.current.id;
      const result = saveCanvasVersion(latestChatRef.current?.canvasData || {});
      if (!result.saved) return false;
      updateChatById(currentChatId, (prev) => ({
        ...prev,
        canvasData: {
          ...(prev.canvasData || {}),
          versions: result.canvasData.versions,
        },
      }));
      return true;
    },
    [updateChatById]
  );

  const handleOpenOriginal = useCallback((target) => {
    setOriginalTarget({ chatId: latestChatRef.current.id, ...target });
  }, []);
  const handleCloseOriginal = useCallback(() => setOriginalTarget(null), []);

  const handleOpenMessageInCanvas = useCallback(
    async (message, citedSource = null) => {
      const currentChat = latestChatRef.current;
      const documentKey = citedSource?.documentKey || message.documentKey;
      // A cited PDF opens beside the answer, at the cited passage, to compare the two.
      if (citedSource && documentKey && /\.pdf$/i.test(citedSource.fileName)) {
        const { fileName, page, quote, claim } = citedSource;
        handleOpenOriginal({ documentKey, fileName, page, quote, claim });
        return;
      }
      soundEngine.play("canvas");
      setSettingsPageOpen(false);

      // A conversa do chat normal segue para o chat do Canvas, para o assistente continuar o mesmo raciocínio.
      const handoff = mergeChatIntoCanvas(currentChat.canvasMessages, currentChat.messages);
      if (handoff.added > 0) {
        updateChatById(currentChat.id, { canvasMessages: handoff.messages });
        setCanvasChatOpen(true);
      }

      // Document attached in this chat: the paged text (with tables and OCR sources), not the summary.
      // Already open in the Canvas: edits made there stay.
      if (citedSource && documentKey && currentChat.canvasData?.documentKey === documentKey) {
        setCanvasTab("preview");
        setCanvasOpen(true);
        return;
      }
      if (documentKey) {
        const stored = await loadAttachedCanvasDocument(documentKey);
        if (stored) {
          updateChatById(currentChat.id, {
            canvasData: {
              title: stored.title,
              content: stored.content,
              documentKey,
              pdfPages: Boolean(message.pdfPages),
              mode: "text",
              isResearchArtifact: false,
              sources: [],
              ocrSources: stored.ocrSources || [],
              ocrPages: stored.ocrPages || [],
            },
          });
          setCanvasTab("preview");
          setCanvasOpen(true);
          return;
        }
      }
      if (citedSource) {
        toastStore.add({ text: t("citation.documentGone"), tone: "error", duration: 5000 });
        return;
      }

      if (message.generatedImageUrl) {
        updateChatById(currentChat.id, {
          canvasData: {
            title: message.canvasTitle || extractDocumentTitle(message.text, ""),
            content: message.text || "",
            imageUrl: message.generatedImageUrl,
            imageBase64: message.generatedImageBase64 || "",
            imageMimeType: message.generatedImageMimeType || "image/png",
            mode: "image",
            isResearchArtifact: false,
            sources: [],
          },
        });
        setCanvasTab("preview");
        setCanvasOpen(true);
        return;
      }

      const docTitle = message.canvasTitle || extractDocumentTitle("", message.text);
      updateChatById(currentChat.id, {
        canvasData: {
          title: docTitle,
          content: message.text || "",
          mode: "text",
          isResearchArtifact: Boolean(message.isResearchArtifact),
          sources: message.sources || [],
        },
      });
      setCanvasTab("preview");
      setCanvasOpen(true);
    },
    [updateChatById, handleOpenOriginal]
  );

  // A file sent in the chat opens its view: a PDF beside the chat, other documents in the Canvas.
  const handleOpenAttachment = useCallback(
    (message, attachment) => {
      const documentKey = attachmentDocumentKey(latestChatRef.current.messages, message.id);
      if (!documentKey) {
        toastStore.add({ text: t("citation.documentGone"), tone: "error", duration: 5000 });
        return;
      }
      handleOpenMessageInCanvas(message, { documentKey, fileName: attachment.name });
    },
    [handleOpenMessageInCanvas]
  );

  const handleDismissCanvasPrompt = useCallback(
    (messageId) => {
      const currentChatId = latestChatRef.current.id;
      updateChatById(currentChatId, (prev) => ({
        ...prev,
        messages: (prev.messages || []).map((m) =>
          m.id === messageId ? { ...m, dismissedCanvasPrompt: true } : m
        ),
      }));
    },
    [updateChatById]
  );

  // Spreadsheet attached: stores the file, shows the summary and asks whether the user wants to view or edit it.
  const offerWorkbookChoice = useCallback(
    async (file, chatId) => {
      const bytes = withFormulaValuesSafe(new Uint8Array(await file.arrayBuffer()));
      const workbookId = `wb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      await saveWorkbookBytes(workbookId, bytes);
      let summaryText;
      try {
        summaryText = summarizeWorkbook(bytes).text;
      } catch {
        summaryText = t("app.notif.sheetReadFailed", { name: file.name });
      }
      const message = {
        id: `msg-a-${Date.now()}`,
        role: "assistant",
        text: summaryText,
        timestamp: Date.now(),
        workbookChoice: {
          workbookId,
          workbookName: file.name,
          title: workbookTitleFromName(file.name),
          resolved: null,
        },
      };
      updateChatById(chatId, (prev) => ({ ...prev, messages: [...(prev.messages || []), message] }));
      soundEngine.play("receive");
    },
    [updateChatById]
  );

  // Spreadsheet attached in the Canvas chat: it opens in the grid, with all sheets, instead of being generated as text.
  const openWorkbookInCanvas = useCallback(
    async (file, chatId) => {
      const bytes = withFormulaValuesSafe(new Uint8Array(await file.arrayBuffer()));
      const workbookId = `wb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const content = contentFromWorkbookBytes(bytes, file.name);
      await saveWorkbookBytes(workbookId, bytes);
      updateChatById(chatId, (prev) => ({
        ...prev,
        canvasData: {
          title: workbookTitleFromName(file.name),
          content,
          mode: "workbook",
          workbookId,
          workbookName: file.name,
          workbookReadOnly: false,
          workbookRevision: 0,
          workbookHasPrevious: false,
          isResearchArtifact: false,
          sources: [],
        },
      }));
      setCanvasTab("preview");
      setCanvasOpen(true);
      return { workbookId, sheetCount: sheetCountOf(bytes) };
    },
    [updateChatById]
  );

  // Choose "View" (read-only) or "Edit in Canvas" (editable, with .xlsx export).
  const handleChooseWorkbookMode = useCallback(
    async (message, mode) => {
      const choice = message.workbookChoice;
      const chatId = latestChatRef.current.id;
      try {
        const bytes = await getWorkbookBytes(choice.workbookId);
        if (!bytes) throw new Error("arquivo não está mais guardado neste navegador");
        const content = contentFromWorkbookBytes(bytes, choice.workbookName);
        updateChatById(chatId, (prev) => ({
          ...prev,
          canvasData: {
            title: choice.title,
            content,
            mode: "workbook",
            workbookId: choice.workbookId,
            workbookName: choice.workbookName,
            workbookReadOnly: mode === "view",
            isResearchArtifact: false,
            sources: [],
          },
          messages: (prev.messages || []).map((m) =>
            m.id === message.id ? { ...m, workbookChoice: { ...m.workbookChoice, resolved: mode } } : m
          ),
        }));
        setCanvasTab("preview");
        setCanvasOpen(true);
      } catch (err) {
        toastStore.add({
          text: t("app.canvasOpenFailed", { name: choice.workbookName, message: err.message }),
          tone: "error",
          duration: 6000,
        });
      }
    },
    [updateChatById]
  );

  const handleRunCanvasQuickAction = useCallback(
    async (actionItem) => {
      const currentChat = latestChatRef.current;
      const currentContent = currentChat?.canvasData?.content || "";
      if (!currentContent.trim()) {
        toastStore.add({ text: `${t("app.notif.emptyDocTitle")} · ${t("app.notif.emptyDocBody")}`, tone: "warning", duration: 4600 });
        return;
      }

      setQuickActionsOpen(false);
      setIsApplyingQuickAction(true);
      try {
        const result = await callGeminiStructuredCanvasAction({
          title: currentChat.canvasData?.title || "",
          content: currentContent,
          actionInstruction: actionItem.instruction,
        });

        updateChatById(currentChat.id, (prev) => ({
          ...prev,
          canvasData: {
            ...(prev.canvasData || {}),
            title: result.title || prev.canvasData?.title || "Documento",
            content: result.content || currentContent,
            mode: "text",
            versions: versionsBeforeReplace(prev.canvasData, result.content || currentContent),
          },
        }));

      } catch (err) {
        addNotification(t("app.notif.quickActionErrorTitle"), err?.message || t("app.notif.processFailed"), "error");
      } finally {
        setIsApplyingQuickAction(false);
      }
    },
    [updateChatById, addNotification]
  );

  const handleExportDocument = useCallback(() => {
    const currentChat = latestChatRef.current;
    const canvasData = currentChat?.canvasData;

    if (canvasData?.mode === "image" && canvasData?.imageUrl) {
      const link = document.createElement("a");
      link.href = canvasData.imageUrl;
      link.download = `${(canvasData.title || "imagem-canvas").toLowerCase().replace(/\s+/g, "-")}.png`;
      link.click();
      addNotification("Imagem exportada", "Download iniciado", "success");
      return;
    }

    if (canvasData?.mode === "workbook" && canvasData?.workbookId) {
      getWorkbookBytes(canvasData.workbookId)
        .then((bytes) => {
          if (!bytes) throw new Error("arquivo não está mais guardado neste navegador");
          const xlsx = toXlsxBytes(bytes, canvasData.workbookName || "");
          downloadWorkbookBytes(xlsx, workbookExportName(canvasData.title), WORKBOOK_MIME_TYPE);
        })
        .catch((err) => toastStore.add({ text: t("app.exportFailed", { message: err.message }), tone: "error", duration: 6000 }));
      return;
    }

    let title = canvasData?.title || "";
    let body = canvasData?.content || "";

    if (!body.trim()) {
      const lastDocMsg = [...(currentChat?.messages || [])]
        .reverse()
        .find((m) => m.role === "assistant" && m.text);
      if (!lastDocMsg) {
        toastStore.add({ text: `${t("app.notif.nothingToExportTitle")} · ${t("app.notif.nothingToExportBody")}`, tone: "warning", duration: 4600 });
        return;
      }
      title = lastDocMsg.canvasTitle || extractDocumentTitle("", lastDocMsg.text);
      body = lastDocMsg.text;
    }

    const markdownContent = title ? `# ${title}\n\n${body}` : body;
    const blob = new Blob([markdownContent], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(title || "documento").toLowerCase().replace(/[^a-z0-9]+/gi, "-")}.md`;
    link.click();
    URL.revokeObjectURL(url);
    addNotification("Documento exportado", "Arquivo .md salvo", "success");
  }, [addNotification]);

  const handleExportAgentsBundle = useCallback(() => {
    const activeSkillBlocks = AGENT_SKILLS.filter((s) => enabledSkills[s.id] !== false)
      .map((s) => `## Skill: ${s.slug} (\`.agents/skills/${s.slug}/SKILL.md\`)\n\n\`\`\`markdown\n${s.skillMd}\n\`\`\``)
      .join("\n\n");

    const bundle = `${agentsMd}\n\n---\n\n# Skills Modulares Ativas\n\n${activeSkillBlocks}`;
    const blob = new Blob([bundle], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "AGENTS.md";
    link.click();
    URL.revokeObjectURL(url);
    addNotification("AGENTS.md exportado", "Regras e skills salvas", "success");
  }, [agentsMd, enabledSkills, addNotification]);

  // --------------------------------------------------------------------------
  // Posicionamento Arrastável do Widget Flutuante do Canvas
  // --------------------------------------------------------------------------
  const clampCanvasWidgetPos = useCallback((x, y, isOpen) => {
    if (typeof window === "undefined") return { x, y };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const panelW = isOpen ? Math.min(520, vw - 32) : 64;
    const panelH = isOpen ? Math.min(Math.round(vh * 0.64) + 120, vh - 32) : 64;
    const margin = 16;
    return {
      x: Math.min(Math.max(margin, x), Math.max(margin, vw - panelW - margin)),
      y: Math.min(Math.max(margin, y), Math.max(margin, vh - panelH - margin)),
    };
  }, []);

  const handleWidgetPointerDown = useCallback(
    (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const rect = e.currentTarget.parentElement?.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      const originX = rect ? rect.left : canvasWidgetPos?.x ?? window.innerWidth - 96;
      const originY = rect ? rect.top : canvasWidgetPos?.y ?? window.innerHeight - 96;

      dragStateRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX,
        startY,
        originX,
        originY,
      };
      fabDraggedRef.current = false;
    },
    [canvasWidgetPos]
  );

  const handleWidgetPointerMove = useCallback(
    (e, isOpen) => {
      const st = dragStateRef.current;
      if (!st.active || st.pointerId !== e.pointerId) return;
      const dx = e.clientX - st.startX;
      const dy = e.clientY - st.startY;
      if (Math.hypot(dx, dy) > 5) {
        fabDraggedRef.current = true;
      }
      if (fabDraggedRef.current) {
        const clamped = clampCanvasWidgetPos(st.originX + dx, st.originY + dy, isOpen);
        setCanvasWidgetPos(clamped);
      }
    },
    [clampCanvasWidgetPos]
  );

  const handleWidgetPointerUp = useCallback((e) => {
    if (dragStateRef.current.pointerId === e.pointerId) {
      dragStateRef.current.active = false;
      dragStateRef.current.pointerId = null;
    }
  }, []);

  // --------------------------------------------------------------------------
  // Envio e Edição de Mensagens (Chat Principal e Chat do Canvas)
  // --------------------------------------------------------------------------
  const executeMainTurn = useCallback(
    async ({ promptText, files = [], options = {}, baseHistory = [], targetChatId, userMsgId = null }) => {
      soundEngine.play("send");
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsGenerating(true);
      setAgentLiveStatus(t("app.agentAnalyzing"));

      const { agentsMd: curAgentsMd, enabledSkills: curSkills } = latestAgentStateRef.current;

      const attachmentMeta = await Promise.all(
        files.map(async (f) => {
          const preview = await buildTabularPreview(f);
          const ocrSources = getOcrSources(f);
          return {
            name: f.name,
            label: getFileDescriptor(f).label,
            ...(preview ? { table: preview } : {}),
            ...(ocrSources ? { ocrSources } : {}),
          };
        })
      );

      if (!userMsgId) {
        const userMessage = {
          id: `msg-u-${Date.now()}`,
          role: "user",
          text: promptText,
          attachments: attachmentMeta,
          options: { model: options.model, search: options.search, research: options.research },
          timestamp: Date.now(),
        };
        updateChatById(targetChatId, (prev) => ({
          ...prev,
          title:
            prev.title === "Nova conversa" && promptText
              ? promptText.slice(0, 42)
              : prev.title,
          messages: [...(prev.messages || []), userMessage],
        }));
      }


      // Last image attempt on Gemini: stores the request to offer a retry through OpenRouter.
      let imageAttempt = null;
      // Grava a imagem gerada no chat (usado pelas nova tentativas).
      const commitGeneratedImage = (imgResult, prompt, chatId) => {
        updateChatById(chatId, (prev) => ({
          ...prev,
          messages: [
            ...(prev.messages || []),
            {
              id: `msg-a-${Date.now()}`,
              role: "assistant",
              text: imgResult.caption,
              modelUsed: imgResult.modelName,
              generatedImageUrl: imgResult.imageUrl,
              generatedImageBase64: imgResult.rawBase64,
              generatedImageMimeType: imgResult.mimeType,
              canvasTitle: extractDocumentTitle(prompt, imgResult.caption),
              isDocument: true,
              timestamp: Date.now(),
            },
          ],
        }));
        soundEngine.play("receive");
      };
      try {
        // Spreadsheet attached with no text: shows the summary and waits for the choice. With a question,
        // the model gets the extracted sheets instead. Only on a new send, not on a retry.
        if (!userMsgId && !promptText.trim()) {
          const workbookFile = files.find(isWorkbookFile);
          if (workbookFile) {
            await offerWorkbookChoice(workbookFile, targetChatId);
            return;
          }
        }
        const earlierQuestions = (baseHistory || []).filter((m) => m.role === "user").map((m) => m.text).slice(-2);
        const askRouting = () =>
          callGeminiDecisionsAPI({ prompt: promptText, files, earlier: earlierQuestions, enabledSkills: curSkills, signal: controller.signal });
        // Started before the attachments are read, so the two waits overlap. The Image button needs no routing.
        const routing = isDecisionsEnabled() && !options.imageMode && needsRouting(promptText, files) ? askRouting() : null;
        routing?.catch(() => {}); // a failure is thrown where the answer is awaited

        // Documents attached in this chat (PDF, Word, PowerPoint): the text is indexed for follow-up questions
        // and kept for the "open in Canvas" button. A read error is shown, and the send goes on with the files.
        const attachedDocFiles = files.filter(isCanvasDocumentFile);
        let attachedDoc = null;
        if (attachedDocFiles.length) {
          try {
            attachedDoc = await prepareAttachedDocument(attachedDocFiles);
          } catch (err) {
            toastStore.add({
              text: t("app.documentReadFailed", { name: attachedDocFiles.map((f) => f.name).join(", "), message: err.message }),
              tone: "error",
              duration: 7000,
            });
          }
        }
        // Follow-up question: the passages of every document attached earlier in this chat that match it go to the model.
        // TXT and Markdown are indexed for follow-up questions only; they do not open in the Canvas.
        const textDocFiles = files.filter(isIndexableTextFile);
        const textDocumentKey = textDocFiles.length ? await indexTextAttachments(textDocFiles).catch(() => null) : null;
        const sentDocumentKey = attachedDoc?.documentKey || textDocumentKey;
        const earlierDocumentKeys = recentDocumentKeys(baseHistory, { exclude: sentDocumentKey });
        // When the question finds nothing in those documents, the chat's model may write search words for it (one call).
        const documentPassages = earlierDocumentKeys.length
          ? await findDocumentPassages(earlierDocumentKeys, promptText, {
              recentQuestions: earlierQuestions,
              // Research and the Image button do not use these passages, so they are not ranked.
              rank: options.research || options.imageMode ? null : (args) => rankPassages({ ...args, signal: controller.signal }),
              rewrite: ({ question, recentQuestions, sample }) =>
                rewriteDocumentQuestion({
                  question,
                  recentQuestions,
                  sample,
                  modelChoice: options.model || getDefaultChatModel(),
                  signal: controller.signal,
                }),
            }).catch(() => "")
          : "";
        // A file with no question gets a short summary; the full text is one button away in the Canvas.
        const documentPrompt = attachedDoc && !promptText.trim()
          ? DOCUMENT_SUMMARY_REQUEST
          : documentPassages
          ? `${promptText}\n\nTrechos dos documentos anexados antes (responda com base neles e cite a fonte copiando o rótulo inteiro do trecho entre colchetes, com o nome do arquivo):\n${documentPassages}`
          : promptText;
        const citationNote = attachedDoc && promptText.trim() ? DOCUMENT_CITATION_RULE : "";

        const decisionInsights = await routing;

        const hasImageFile = files.some((f) => getFileDescriptor(f).category === "image");
        const wantsImage = shouldGenerateImage({
          promptText,
          imageMode: Boolean(options.imageMode),
          decisionIntent: decisionInsights?.intent,
          intentConfidence: decisionInsights?.intentConfidence,
          hasImageFile,
          research: Boolean(options.research),
          search: Boolean(options.search),
        });

        // Gráfico só quando o pedido ou um arquivo de dados para analisar pedem; o resto fica em texto.
        // The skill of this message also decides how much room the answer has (tables and charts).
        const chatSkillId = resolveChatSkillId({
          ...chatSkillContext(files),
          prompt: promptText,
          enabledSkills: curSkills,
          decisionSkill: decisionInsights?.selectedSkill ?? null,
        });
        const chartAllowed = allowsChartInChat({ promptText, files, deepAnalysis: chatSkillId === "deep_data_analysis" });

        if (wantsImage) {
          setAgentLiveStatus("Gerando imagem com Nano Banana…");
          const prevImgMsg = [...baseHistory]
            .reverse()
            .find((m) => m.role === "assistant" && m.generatedImageBase64);

          imageAttempt = {
            prompt: promptText,
            files,
            previousImageBase64: prevImgMsg?.generatedImageBase64 || null,
            previousImageMimeType: prevImgMsg?.generatedImageMimeType || "image/png",
            imageModel: options.imageModel || getDefaultImageModel(),
          };
          const imgResult = await callNanoBananaImageAPI({
            ...imageAttempt,
            signal: controller.signal,
          });

          const assistantMsg = {
            id: `msg-a-${Date.now()}`,
            role: "assistant",
            text: imgResult.caption,
            modelUsed: imgResult.modelName,
            generatedImageUrl: imgResult.imageUrl,
            generatedImageBase64: imgResult.rawBase64,
            generatedImageMimeType: imgResult.mimeType,
            canvasTitle: extractDocumentTitle(promptText, imgResult.caption),
            isDocument: true,
            timestamp: Date.now(),
          };

          updateChatById(targetChatId, (prev) => ({
            ...prev,
            messages: [...(prev.messages || []), assistantMsg],
          }));
          soundEngine.play("receive");
          return;
        }

        // A request about connected apps goes to the background agent when the local server answers here.
        // On the published site, or if the task cannot be created, the chat answers as usual.
        if (shouldUseAgent({ prompt: promptText, files, options }) && (await serverAvailable())) {
          const task = await createTask(promptText, {
            agentsMd: curAgentsMd,
            history: baseHistory,
            modelChoice: options.model || getDefaultChatModel(),
            enabledSkills: curSkills,
          }).catch((err) => {
            addNotification(t("agents.unavailableTitle"), err?.message || t("agents.unavailableText"), "error");
            return null;
          });
          if (task) {
            updateChatById(targetChatId, (prev) => ({
              ...prev,
              messages: [
                ...(prev.messages || []),
                {
                  id: `msg-a-${Date.now()}`,
                  role: "assistant",
                  text: t("agents.working"),
                  modelUsed: task.model,
                  agentTask: taskState({ task }),
                  timestamp: Date.now(),
                },
              ],
            }));
            soundEngine.play("receive");
            return;
          }
        }

        let result;
        let researchPlan = null;
        let researchDocKey = null;
        // Steps of this answer (research or ordinary agent steps), saved on the message.
        let agentSteps = [];
        if (options.research) {
          // Deep Research: planner, parallel search workers and a cited report, all with the same model the user picked.
          const researchCall = (args) =>
            callGeminiTextAPI({
              modelChoice: options.model || getDefaultChatModel(),
              history: [],
              files: [],
              decisionInsights: null,
              agentsMd: curAgentsMd,
              // Deep Research has its own planner, worker and synthesis instructions: no skill is picked from their text.
              enabledSkills: NO_AGENT_SKILLS,
              ...args,
              signal: controller.signal,
            });
          // Documents attached to this send: their OCR pages become passages the workers can cite as "documento".
          const documentIndex = options.documentKey
            ? await loadDocumentIndexByKey(options.documentKey)
            : await loadOrBuildDocumentIndex(files);
          // Saved on the message so a resume (which has no attachments) finds the same passages.
          researchDocKey = documentIndex ? (files.length ? documentSetKey(files) : options.documentKey || null) : null;
          // Loaded on first use, so LangGraph stays out of the app's first download.
          const { runResearchForChat } = await import("./services/deepResearchRunner");
          const research = await runResearchForChat({
            question: promptText,
            callText: researchCall,
            // Research always asks the router, even when the chat would not have called it.
            callDecisions: async () =>
              decisionInsights ?? (await askRouting()),
            // The plan is shown in the chat as a card; the run continues only when the person resumes it.
            approve: async () => Boolean(options.resumePlan),
            documentIndex,
            checkCoverage: makeCoverageCheck({ signal: controller.signal }),
            documentsAlone: (args) => passagesAnswerAlone({ ...args, signal: controller.signal }),
            resume: options.resumePlan || null,
            onStatus: (label) => setAgentLiveStatus(label),
            onSteps: (steps) => setLiveResearchSteps(steps),
            signal: controller.signal,
          });
          if (research.cancelled) {
            setAgentLiveStatus("");
            setLiveResearchSteps([]);
            if (research.plan) {
              updateChatById(targetChatId, (prev) => ({
                ...prev,
                messages: [
                  ...(prev.messages || []),
                  {
                    id: `msg-a-${Date.now()}`,
                    role: "assistant",
                    text: t("research.paused"),
                    modelUsed: options.model || getDefaultChatModel(),
                    isResearchArtifact: true,
                    researchPlan: research.plan,
                    researchQuestion: promptText,
                    researchDocKey,
                    timestamp: Date.now(),
                  },
                ],
              }));
              soundEngine.play("receive");
            }
            return;
          }
          researchPlan = research.plan;
          agentSteps = research.steps || [];
          result = {
            text: research.text,
            resolvedLabel: `Deep Research (${research.researchMode}) · ${options.model || getDefaultChatModel()}`,
            sources: research.sources,
            thoughts: "",
            agentTrace: [],
          };
        } else {
          // Histórico que vai ao modelo: trecho recente + resumo do que saiu do contexto (compacta quando preciso).
          const savedSummary = latestChatRef.current?.id === targetChatId ? latestChatRef.current.contextSummary : null;
          const memory = await prepareChatMemory({
            messages: baseHistory,
            summary: savedSummary,
            summarize: ({ previousSummary, messages }) =>
              summarizeConversation({
                previousSummary,
                messages,
                modelChoice: options.model || getDefaultChatModel(),
                signal: controller.signal,
              }),
          });
          if (memory.newSummary) updateChatById(targetChatId, { contextSummary: memory.newSummary });

          // The rules of the app go as a note, so they do not count when choosing model, reasoning and skill.
          const promptNote = [
            files.some(isWorkbookFile) ? workbookChatRule(chatSkillId) : "",
            chartAllowed ? "" : CHART_NOT_ALLOWED_RULE,
            citationNote,
          ].filter(Boolean).join("\n\n");
          result = await callGeminiTextAPI({
            prompt: documentPrompt,
            promptNote,
            skillPrompt: promptText,
            history: memory.history,
            contextSummary: memory.summary,
            files,
            modelChoice: options.model || getDefaultChatModel(),
            search: Boolean(options.search),
            research: false,
            decisionInsights,
            appTools: appChatTools(),
            agentsMd: curAgentsMd,
            enabledSkills: curSkills,
            onAgentStep: (step) => {
              if (step?.label) setAgentLiveStatus(step.label);
              // Only real tool or agent use is listed; model routing and reasoning text are not tools.
              if ((step?.label || step?.type) && isToolUseStep(step)) {
                agentSteps = [...agentSteps, agentStepToEntry(step, agentSteps.length)];
                setLiveResearchSteps(agentSteps);
              }
            },
            signal: controller.signal,
          });
        }

        // [Fonte: ...] in the answer must point to a page that was really sent. The pages of a document that
        // could not be read are not known, so nothing is checked then.
        const ocrPages = files.flatMap((f) => getOcrPages(f) || []).map((p) => p.source);
        const sentDocumentPages = mergeDocumentPages(ocrPages, attachedDoc?.combined.ocrPages, files.map((f) => ({ fileName: f.name })))
          .filter((p) => !result.unsentPages?.some((u) => u.fileName === p.fileName && u.page === p.page));
        const pagesKnown = attachedDoc || (ocrPages.length > 0 && !attachedDocFiles.length);
        if (pagesKnown && result.text) {
          result = { ...result, text: validateDocumentCitations(result.text, sentDocumentPages).text };
        }

        // Each document citation gets a number and the passage behind it, for the reference card.
        const webSources = result.sources || [];
        const cited = await documentSourcesFor({
          text: result.text,
          files,
          documentKeys: [sentDocumentKey, ...earlierDocumentKeys, researchDocKey],
          sources: webSources,
        }).catch(() => ({ text: result.text, sources: webSources }));
        result = { ...result, text: cited.text, sources: cited.sources };
        const citedPassages = cited.passages ?? [];

        const docWorthy =
          Boolean(decisionInsights?.openInCanvas) ||
          isDocumentWorthy(promptText, result.text, {
            research: Boolean(options.research),
            imageMode: false,
          });

        const assistantMsg = {
          id: `msg-a-${Date.now()}`,
          role: "assistant",
          text: result.text,
          modelUsed: decisionInsights?.summaryBadge
            ? `${result.resolvedLabel} · ${decisionInsights.summaryBadge}`
            : result.resolvedLabel,
          sources: result.sources || [],
          // The reasoning block shows only for a request that is a task on its own, not for a file alone.
          thoughts: needsTask({ prompt: promptText, search: Boolean(options.search), research: Boolean(options.research) }) ? result.thoughts || "" : "",
          agentTrace: [
            ...(decisionInsights
              ? [
                  {
                    type: "decision",
                    title: `Decisions API: intenção "${decisionInsights.intent ?? "—"}" · complexidade ${decisionInsights.complexityScore ?? "—"}/3`,
                    detail: `web=${decisionInsights.needsLiveWeb ? "sim" : "não"} · canvas=${decisionInsights.openInCanvas ? "sim" : "não"}`,
                  },
                ]
              : []),
            ...(result.agentTrace || []),
          ],
          isDocument: docWorthy || Boolean(attachedDoc),
          documentKey: sentDocumentKey || null,
          pdfPages: Boolean(attachedDoc?.pdfPages),
          isResearchArtifact: Boolean(options.research),
          chartAllowed,
          // Keeps the plan and question so the research card can show progress and resume unfinished subquestions.
          researchPlan,
          researchDocKey,
          agentSteps: finishResearchSteps(agentSteps, true),
          researchQuestion: researchPlan ? promptText : "",
          // App action waiting for the person's confirmation (see AppActionCard).
          pendingAction: result.pendingAction || null,
          canvasTitle: attachedDoc ? attachedDoc.combined.title : docWorthy ? extractDocumentTitle(promptText, result.text) : "",
          timestamp: Date.now(),
        };

        updateChatById(targetChatId, (prev) => ({
          ...prev,
          messages: [...(prev.messages || []), assistantMsg],
        }));
        soundEngine.play("receive");
        // Runs after the answer is on screen. It only marks the citations: the text never changes.
        checkCitations({ text: assistantMsg.text, sources: assistantMsg.sources, passages: citedPassages })
          .then((citationChecks) => {
            if (!citationChecks) return;
            updateChatById(targetChatId, (prev) => ({
              ...prev,
              messages: prev.messages.map((m) => (m.id === assistantMsg.id ? { ...m, citationChecks } : m)),
            }));
          })
          .catch(() => {});
        // Só avisa quando a pessoa saiu da aba: com a aba aberta, a resposta já aparece na tela.
        if (typeof document !== "undefined" && document.visibilityState === "hidden") {
          addNotification("Resposta concluída", result.resolvedLabel || "", "success", null, "responses");
        }
      } catch (err) {
        if (err?.name === "AbortError") {
          // Parar a geração foi escolha da pessoa: não gera aviso.
        } else {
          const isImageError = err instanceof GeminiQuotaError || err instanceof GeminiBusyError;
          // Gemini image error: offers a retry (503) and the OpenRouter alternative (quota), without switching the provider.
          const canRetryWithOpenRouter =
            isImageError && imageAttempt && getOpenRouterApiKey() && getFunctionPrefs("image").model;
          const openRouterAction = canRetryWithOpenRouter
            ? {
                label: "Tentar com OpenRouter",
                run: async () => {
                  try {
                    const imgResult = await generateImageWithOpenRouter(imageAttempt);
                    commitGeneratedImage(imgResult, imageAttempt.prompt, targetChatId);
                  } catch (retryErr) {
                    addNotification(t("app.notif.openRouterErrorTitle"), retryErr?.message || t("app.notif.openRouterFailed"), "error");
                  }
                },
              }
            : null;
          const retryAction =
            err instanceof GeminiBusyError && imageAttempt
              ? {
                  label: "Tentar de novo",
                  run: async () => {
                    addNotification("Tentando gerar a imagem de novo…", "");
                    try {
                      const imgResult = await callNanoBananaImageAPI({ ...imageAttempt, signal: undefined });
                      commitGeneratedImage(imgResult, imageAttempt.prompt, targetChatId);
                    } catch (retryErr) {
                      addNotification("Erro na geração", retryErr?.message || "Falha na geração de imagem", "error", null, null, [
                        retryAction,
                      ].filter(Boolean));
                    }
                  },
                }
              : null;
          const imageActions = [retryAction, openRouterAction].filter(Boolean);
          addNotification(
            "Erro na geração",
            err?.message || "Falha na comunicação com a API",
            "error",
            null,
            null,
            isImageError && imageActions.length ? imageActions : null
          );
        }
      } finally {
        setIsGenerating(false);
        setAgentLiveStatus("");
        setLiveResearchSteps([]);
        abortControllerRef.current = null;
      }
    },
    [updateChatById, addNotification, offerWorkbookChoice]
  );

  const handleSendMainMessage = useCallback(
    (promptText, files, options) => {
      const currentChat = latestChatRef.current;
      executeMainTurn({
        promptText,
        files,
        options,
        baseHistory: currentChat.messages || [],
        targetChatId: currentChat.id,
      });
    },
    [executeMainTurn]
  );

  // Resumes a research run: only the subquestions not yet done run again, with no new user message in the chat.
  const handleResumeResearch = useCallback(
    (message) => {
      if (!message?.researchPlan) return;
      const currentChat = latestChatRef.current;
      executeMainTurn({
        promptText: message.researchQuestion || message.researchPlan.question || "",
        files: [],
        options: { research: true, resumePlan: message.researchPlan, documentKey: message.researchDocKey || null },
        baseHistory: currentChat.messages || [],
        targetChatId: currentChat.id,
        userMsgId: "resume",
      });
    },
    [executeMainTurn]
  );

  // Cancels a paused research plan: the card goes away and the message says so.
  const handleCancelResearch = useCallback(
    (message) => {
      const chatId = latestChatRef.current.id;
      updateChatById(chatId, (prev) => ({
        ...prev,
        messages: (prev.messages || []).map((m) =>
          m.id === message.id
            ? { ...m, text: t("research.cancelled"), researchPlan: null, researchQuestion: "" }
            : m
        ),
      }));
    },
    [updateChatById]
  );

  const handleEditMainCommand = useCallback(
    (messageId, newText) => {
      const currentChat = latestChatRef.current;
      const msgs = currentChat.messages || [];
      const idx = msgs.findIndex((m) => m.id === messageId);
      if (idx === -1) return;

      const updatedUserMsg = { ...msgs[idx], text: newText, editedAt: Date.now() };
      const keptHistory = [...msgs.slice(0, idx), updatedUserMsg];
      // Resumo que cobre a mensagem editada (ou o que vem depois dela) não vale mais: sai do chat.
      const summaryCutoff = msgs.findIndex((m) => m.id === currentChat.contextSummary?.upToMessageId);
      const summaryStale = currentChat.contextSummary && summaryCutoff >= idx;

      updateChatById(currentChat.id, {
        messages: keptHistory,
        ...(summaryStale ? { contextSummary: null } : {}),
      });
      executeMainTurn({
        promptText: newText,
        files: [],
        options: msgs[idx].options || { model: "Auto" },
        baseHistory: keptHistory.slice(0, -1),
        targetChatId: currentChat.id,
        userMsgId: messageId,
      });
    },
    [updateChatById, executeMainTurn]
  );

  // Confirms or cancels an app action the model asked for. Nothing runs until the person presses confirm.
  const decideAppAction = useCallback(
    async (messageId, approve) => {
      const chatId = latestChatRef.current.id;
      const setAction = (patch) =>
        updateChatById(chatId, (prev) => ({
          ...prev,
          messages: (prev.messages || []).map((m) =>
            m.id === messageId && m.pendingAction ? { ...m, pendingAction: { ...m.pendingAction, ...patch } } : m
          ),
        }));
      const action = (latestChatRef.current.messages || []).find((m) => m.id === messageId)?.pendingAction;
      if (!action || action.status !== "pending") return;
      if (!approve) {
        setAction({ status: "cancelled" });
        return;
      }
      setAction({ status: "running" });
      try {
        await runConfirmedAppAction(action);
        setAction({ status: "done" });
      } catch (err) {
        setAction({ status: "failed", error: err?.message || "" });
      }
    },
    [updateChatById]
  );

  const handleStopGenerating = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const executeCanvasTurn = useCallback(
    async ({ promptText, files = [], options = {}, baseCanvasMessages = [], targetChatId, userMsgId = null }) => {
      // The reply language follows the person: this message, else the last message of the person in this Canvas chat.
      const replyLang = languageForReply(promptText, latestChatRef.current?.messages, latestChatRef.current?.canvasMessages) || undefined;
      soundEngine.play("send");
      canvasAbortControllerRef.current?.abort();
      const controller = new AbortController();
      canvasAbortControllerRef.current = controller;

      setIsCanvasGenerating(true);

      const { agentsMd: curAgentsMd, enabledSkills: curSkills } = latestAgentStateRef.current;

      if (!userMsgId) {
        const userCanvasMsg = {
          id: `cmsg-u-${Date.now()}`,
          role: "user",
          text: promptText || "Atualizar documento",
          options: { model: options.model, search: options.search, research: options.research },
          timestamp: Date.now(),
        };
        updateChatById(targetChatId, (prev) => ({
          ...prev,
          canvasMessages: [...(prev.canvasMessages || []), userCanvasMsg],
        }));
      }

      try {
        let currentCanvas = latestChatRef.current?.canvasData || {};
        // PDF, Word or PowerPoint attached in the Canvas chat: the text goes straight to the Canvas, page by page.
        // Only this chat does it; in the normal chat the file keeps the summary and the RAG flow.
        const canvasDocFiles = files.filter(isCanvasDocumentFile);
        let extractedDoc = null;
        if (canvasDocFiles.length) {
          const extractions = [];
          for (const file of canvasDocFiles) extractions.push(await extractDocumentForCanvas(file));
          extractedDoc = combineExtractedDocuments(extractions);
          await rememberOcrLines(documentSetKey(canvasDocFiles), canvasDocFiles);
          const extractedCanvasData = {
            title: extractedDoc.title,
            content: extractedDoc.content,
            documentKey: rememberAttachedFiles(canvasDocFiles),
            pdfPages: hasPdfFiles(canvasDocFiles),
            mode: "text",
            workbookId: null,
            workbookName: null,
            workbookReadOnly: false,
            workbookRevision: 0,
            workbookHasPrevious: false,
            imageUrl: null,
            imageBase64: null,
            imageMimeType: null,
            sources: [],
            ocrSources: extractedDoc.ocrSources,
            ocrPages: extractedDoc.ocrPages,
          };
          currentCanvas = { ...currentCanvas, ...extractedCanvasData };
          updateChatById(targetChatId, (prev) => ({
            ...prev,
            canvasData: {
              ...(prev.canvasData || {}),
              ...extractedCanvasData,
              versions: versionsBeforeReplace(prev.canvasData, extractedDoc.content),
            },
          }));
          if (!promptText.trim()) {
            updateChatById(targetChatId, (prev) => ({
              ...prev,
              canvasMessages: [
                ...(prev.canvasMessages || []),
                {
                  id: `cmsg-a-${Date.now()}`,
                  role: "assistant",
                  text: t("app.canvasFileExtracted", { name: extractedDoc.names }, replyLang),
                  timestamp: Date.now(),
                },
              ],
            }));
            soundEngine.play("receive");
            return;
          }
        }
        const hasExistingDoc = Boolean((currentCanvas.content || "").trim());
        // Fontes do OCR local deste envio: o documento do Canvas as mostra abaixo do texto.
        const turnOcrSources = files.flatMap((f) => getOcrSources(f) || []);

        if (options.imageMode || currentCanvas.mode === "image") {
          const imgRes = await callNanoBananaImageAPI({
            prompt: promptText,
            files,
            previousImageBase64: currentCanvas.imageBase64 || null,
            previousImageMimeType: currentCanvas.imageMimeType || "image/png",
            imageModel: options.imageModel || getDefaultImageModel(),
            signal: controller.signal,
          });

          updateChatById(targetChatId, (prev) => ({
            ...prev,
            canvasData: {
              ...(prev.canvasData || {}),
              title: prev.canvasData?.title || extractDocumentTitle(promptText, imgRes.caption),
              content: imgRes.caption,
              imageUrl: imgRes.imageUrl,
              imageBase64: imgRes.rawBase64,
              imageMimeType: imgRes.mimeType,
              mode: "image",
            },
            canvasMessages: [
              ...(prev.canvasMessages || []),
              {
                id: `cmsg-a-${Date.now()}`,
                role: "assistant",
                text: t("app.imageUpdatedCanvas"),
                timestamp: Date.now(),
              },
            ],
          }));
          soundEngine.play("receive");
          return;
        }

        // Spreadsheet attached here opens in the Canvas grid. A request sent with it edits that sheet.
        const newWorkbook = !userMsgId ? files.find(isWorkbookFile) : undefined;
        let workbookId = currentCanvas.mode === "workbook" && currentCanvas.workbookId ? currentCanvas.workbookId : null;
        let workbookRevision = currentCanvas.workbookRevision || 0;
        let turnFiles = files;
        if (newWorkbook) {
          const opened = await openWorkbookInCanvas(newWorkbook, targetChatId);
          workbookId = opened.workbookId;
          workbookRevision = 0;
          turnFiles = files.filter((f) => f !== newWorkbook);
          if (!promptText.trim()) {
            updateChatById(targetChatId, (prev) => ({
              ...prev,
              canvasMessages: [
                ...(prev.canvasMessages || []),
                {
                  id: `cmsg-a-${Date.now()}`,
                  role: "assistant",
                  text: t("workbook.openedInCanvas", { name: newWorkbook.name, count: opened.sheetCount }),
                  timestamp: Date.now(),
                },
              ],
            }));
            soundEngine.play("receive");
            return;
          }
        }
        // Histórico do chat do Canvas enviado ao modelo: trecho recente + resumo (mesma memória do chat normal).
        const savedCanvasSummary = latestChatRef.current?.id === targetChatId ? latestChatRef.current.canvasContextSummary : null;
        const canvasMemory = await prepareChatMemory({
          messages: baseCanvasMessages,
          summary: savedCanvasSummary,
          summarize: ({ previousSummary, messages }) =>
            summarizeConversation({
              previousSummary,
              messages,
              modelChoice: options.model || getDefaultChatModel(),
              signal: controller.signal,
            }),
        });
        if (canvasMemory.newSummary) updateChatById(targetChatId, { canvasContextSummary: canvasMemory.newSummary });

        // Planilha aberta no Canvas: o pedido altera essa mesma planilha, sem trocar a grade por texto.
        if (workbookId) {
          const stored = await getWorkbookBytes(workbookId);
          if (!stored) throw new Error(t("workbook.originalGone"));
          const editable = workbookToEditableJson(stored);
          const tooLarge = new Set(editable.sheets.filter((s) => s.truncated).map((s) => s.name));
          const sheetsJson = JSON.stringify(editable.sheets.map(({ name, cells, truncated }) => ({ nome: name, celulas: cells, truncada: truncated })));
          const result = await callGeminiTextAPI({
            prompt: `Pedido do usuário: ${promptText}\n\nPlanilha atual (JSON):\n${sheetsJson}`,
            skillPrompt: promptText,
            history: canvasMemory.history,
            contextSummary: canvasMemory.summary,
            files: turnFiles,
            modelChoice: options.model || getDefaultChatModel(),
            search: false,
            research: false,
            isIncrementalEdit: true,
            agentsMd: curAgentsMd,
            enabledSkills: curSkills,
            systemInstruction: workbookSystemPrompt(),
            signal: controller.signal,
          });
          const reply = parseWorkbookReply(result.text);
          let chatText = reply.chat || t("app.canvasNoChange");
          let nextState = null;
          if (reply.edit) {
            const { bytes: next, applied, skipped, missing } = applyWorkbookEdit(stored, reply.edit, tooLarge);
            if (applied.length) {
              // The previous version is kept so "undo" can bring it back.
              await saveWorkbookBytes(workbookId + PREVIOUS_SUFFIX, stored);
              await saveWorkbookBytes(workbookId, next);
              nextState = {
                // The edited file is always .xlsx, so its text is read as a workbook.
                content: contentFromWorkbookBytes(next, "planilha.xlsx"),
                workbookRevision: workbookRevision + 1,
                workbookHasPrevious: true,
              };
            }
            if (skipped.length) chatText = `${chatText}\n\n${t("workbook.tooLargeToEdit", { names: skipped.join(", ") })}`;
            if (missing.length) chatText = `${chatText}\n\n${t("workbook.sheetNotFound", { names: missing.join(", ") })}`;
          }
          updateChatById(targetChatId, (prev) => ({
            ...prev,
            ...(nextState ? { canvasData: { ...(prev.canvasData || {}), ...nextState } } : {}),
            canvasMessages: [
              ...(prev.canvasMessages || []),
              { id: `cmsg-a-${Date.now()}`, role: "assistant", text: chatText, timestamp: Date.now() },
            ],
          }));
          soundEngine.play("receive");
          return;
        }

        // Pedido genérico de edição ("Melhore isso."): pergunta o que mudar antes de o modelo reescrever o texto.
        // isVagueEdit reads Portuguese; the decision model covers short requests in other words and languages.
        // Repeating a vague request is not an answer: it asks again. An answer has criteria, or says "pode decidir".
        if (
          hasExistingDoc &&
          files.length === 0 &&
          (isVagueEdit(promptText) ||
            (await askVagueEdit({
              prompt: promptText,
              earlier: baseCanvasMessages.filter((m) => m.role === "user").map((m) => m.text).slice(-2),
              signal: controller.signal,
            })))
        ) {
          updateChatById(targetChatId, (prev) => ({
            ...prev,
            canvasMessages: [
              ...(prev.canvasMessages || []),
              { id: `cmsg-a-${Date.now()}`, role: "assistant", text: t("app.canvasClarifyVague", {}, replyLang || "pt"), timestamp: Date.now() },
            ],
          }));
          soundEngine.play("receive");
          return;
        }

        const canvasSystemPrompt = `${staticAgentSystemPrompt}

Você está operando no modo CANVAS EDITORIAL.
Título atual do documento: "${currentCanvas.title || "Sem título"}"
Conteúdo atual do documento:
"""
${currentCanvas.content || ""}
"""

${extractedDoc ? "O conteúdo do arquivo anexado já foi colocado no documento do Canvas, página por página. Responda o pedido no chat, de forma curta, sem repetir o documento, e use \"documento\": null, a menos que o usuário peça uma alteração.\n\n" : ""}Instrução: responda SEMPRE com um JSON válido, sem texto fora dele, no formato {"resposta":"mensagem curta para o chat do Canvas","documento":"texto completo e atualizado do documento em Markdown, ou null"}. Use "documento" somente quando o usuário pedir uma alteração real do documento; nesse caso mantenha a formatação limpa em Markdown. Para perguntas, esclarecimentos, confirmações ou explicações, use "documento": null e escreva a resposta em "resposta". Nunca coloque perguntas ou comentários dentro de "documento". Quando o usuário pedir gráfico ou tabela de dados, inclua um bloco de código com a linguagem "chart" contendo JSON válido no formato {"type":"bar"|"line"|"area"|"pie","title":"...","xKey":"coluna de categorias","series":["coluna numérica"],"data":[{...}]}; nunca use imagem para gráfico. Quando o documento usar texto do bloco "Texto reconhecido por OCR local", cite a fonte no próprio texto, logo após cada trecho usado, no formato [Fonte: "arquivo", página N] (sem página, use [Fonte: "arquivo"]); não invente fontes.

${CANVAS_CLARIFY_RULE}`;

        const callCanvasModel = (retryNote = "") =>
          callGeminiTextAPI({
            prompt: retryNote ? `${promptText}\n\n${retryNote}` : promptText,
            skillPrompt: promptText,
            history: canvasMemory.history,
            contextSummary: canvasMemory.summary,
            files,
            modelChoice: options.model || getDefaultChatModel(),
            search: Boolean(options.search),
            research: Boolean(options.research),
            isIncrementalEdit: hasExistingDoc,
            agentsMd: curAgentsMd,
            enabledSkills: curSkills,
            systemInstruction: canvasSystemPrompt,
            signal: controller.signal,
          });
        let result = await callCanvasModel();
        // JSON quebrado: uma nova tentativa, com o aviso. Se ainda não lê, o Canvas não muda e o chat avisa.
        if (isBrokenCanvasReply(result.text)) result = await callCanvasModel(t("app.canvasJsonRetry"));
        const editNotApplied = isBrokenCanvasReply(result.text);

        // Conversa vai para o chat do Canvas; só "documento" substitui o texto. Respostas vazias ou não estruturadas não apagam nada.
        const reply = parseCanvasReply(result.text);
        // Páginas do OCR deste envio e dos anteriores do Canvas: uma edição sem anexos novos ainda pode citar arquivos antigos.
        const turnDocumentPages = files.flatMap((f) => getOcrPages(f) || []).map((p) => p.source);
        const knownDocumentPages = mergeDocumentPages(currentCanvas.ocrPages, turnDocumentPages);
        const nextContent =
          reply.document && knownDocumentPages.length
            ? validateDocumentCitations(reply.document, knownDocumentPages).text
            : reply.document;
        const chatText =
          editNotApplied ? t("app.canvasEditNotApplied") :
          reply.chat ||
          (nextContent
            ? t("app.docUpdatedCanvas")
            : extractedDoc
            ? t("app.canvasFileExtracted", { name: extractedDoc.names }, replyLang)
            : t("app.canvasNoChange"));

        if (nextContent) {
          const nextTitle =
            currentCanvas.title || extractDocumentTitle(promptText, nextContent);

          updateChatById(targetChatId, (prev) => ({
            ...prev,
            canvasData: {
              ...(prev.canvasData || {}),
              title: nextTitle,
              content: nextContent,
              mode: "text",
              versions: versionsBeforeReplace(prev.canvasData, nextContent),
              // Mantém as fontes anteriores só enquanto o texto ainda tiver citações [n].
              sources: result.sources?.length
                ? result.sources
                : /\[\d+\]/.test(nextContent)
                ? prev.canvasData?.sources || []
                : [],
              // Fontes do OCR: as do envio atual, ou as anteriores enquanto o texto ainda citar [Fonte: ...].
              ocrSources: turnOcrSources.length
                ? turnOcrSources
                : /\[Fonte:/.test(nextContent)
                ? prev.canvasData?.ocrSources || []
                : [],
              // Páginas conhecidas, para validar as citações de edições seguintes.
              ocrPages: knownDocumentPages,
            },
            canvasMessages: [
              ...(prev.canvasMessages || []),
              { id: `cmsg-a-${Date.now()}`, role: "assistant", text: chatText, timestamp: Date.now() },
            ],
          }));
          soundEngine.play("receive");
          addNotification("Canvas atualizado", "Documento atualizado pelo chat do Canvas", "success", "canvas", "responses");
        } else {
          updateChatById(targetChatId, (prev) => ({
            ...prev,
            canvasMessages: [
              ...(prev.canvasMessages || []),
              { id: `cmsg-a-${Date.now()}`, role: "assistant", text: chatText, timestamp: Date.now() },
            ],
          }));
          soundEngine.play("receive");
        }
      } catch (err) {
        if (err?.name !== "AbortError") {
          const message = err?.message || t("app.notif.updateFailed");
          // O erro aparece no próprio chat do Canvas, para não parecer que o pedido foi ignorado.
          updateChatById(targetChatId, (prev) => ({
            ...prev,
            canvasMessages: [
              ...(prev.canvasMessages || []),
              {
                id: `cmsg-e-${Date.now()}`,
                role: "assistant",
                text: t("app.canvasTurnFailed", { message }),
                timestamp: Date.now(),
              },
            ],
          }));
          addNotification(t("app.notif.canvasChatErrorTitle"), message, "error");
        }
      } finally {
        setIsCanvasGenerating(false);
        canvasAbortControllerRef.current = null;
      }
    },
    [staticAgentSystemPrompt, updateChatById, addNotification, openWorkbookInCanvas]
  );

  const handleSendCanvasMessage = useCallback(
    (promptText, files, options) => {
      const currentChat = latestChatRef.current;
      executeCanvasTurn({
        promptText,
        files,
        options,
        baseCanvasMessages: currentChat.canvasMessages || [],
        targetChatId: currentChat.id,
      });
    },
    [executeCanvasTurn]
  );

  const handleEditCanvasCommand = useCallback(
    (messageId, newText) => {
      const trimmed = (newText || "").trim();
      setEditingCanvasMsgId(null);
      if (!trimmed) return;

      const currentChat = latestChatRef.current;
      const msgs = currentChat.canvasMessages || [];
      const idx = msgs.findIndex((m) => m.id === messageId);
      if (idx === -1) return;

      const updatedMsg = { ...msgs[idx], text: trimmed };
      const kept = [...msgs.slice(0, idx), updatedMsg];

      updateChatById(currentChat.id, { canvasMessages: kept });
      executeCanvasTurn({
        promptText: trimmed,
        files: [],
        options: msgs[idx].options || { model: "Auto" },
        baseCanvasMessages: kept.slice(0, -1),
        targetChatId: currentChat.id,
        userMsgId: messageId,
      });
    },
    [updateChatById, executeCanvasTurn]
  );

  const handleStopCanvasGenerating = useCallback(() => {
    canvasAbortControllerRef.current?.abort();
  }, []);

  // --------------------------------------------------------------------------
  // Render-derived data (memoized for smoothness)
  // --------------------------------------------------------------------------
  const filteredChats = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return chats
      .filter((c) => (historyTab === "archived" ? c.archived : !c.archived))
      .filter((c) => !q || c.title.toLowerCase().includes(q))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }, [chats, historyTab, historySearch]);

  const hasMainDocument = useMemo(
    () =>
      (activeChat?.messages || []).some(
        (m) => m.role === "assistant" && (m.isDocument || m.generatedImageUrl)
      ),
    [activeChat?.messages]
  );

  const showExportButton = canvasOpen || hasMainDocument;
  const originalOpen = originalTarget?.chatId === activeChatId && !settingsPageOpen;
  // Document of the Canvas, or of the chat: the citations of the Canvas chat open its original.
  const canvasChatDocumentKey =
    activeChat?.canvasData?.documentKey ||
    [...(activeChat?.messages || [])].reverse().find((m) => m.documentKey)?.documentKey ||
    null;
  const hasMessages = (activeChat?.messages?.length || 0) > 0;
  const isPureTextCanvas =
    canvasOpen &&
    activeChat?.canvasData?.mode !== "image" &&
    !activeChat?.canvasData?.isResearchArtifact;

  const hasSpreadsheetTables = useMemo(
    () =>
      activeChat?.canvasData?.mode !== "image" &&
      hasCanvasTables(activeChat?.canvasData?.content || "") &&
      !hasCanvasChart(activeChat?.canvasData?.content || ""),
    [activeChat?.canvasData?.mode, activeChat?.canvasData?.content]
  );

  const spreadsheetEditable =
    canvasTab === "editor" && canvasEditorView === "sheet";

  const isWorkbookCanvas =
    activeChat?.canvasData?.mode === "workbook" && Boolean(activeChat?.canvasData?.workbookId);

  const isSpreadsheetCanvas =
    isWorkbookCanvas ||
    (hasSpreadsheetTables && spreadsheetEditable);

  const canvasWordCount = useMemo(() => {
    const raw = activeChat?.canvasData?.content?.trim();
    return raw ? raw.split(/\s+/).length : 0;
  }, [activeChat?.canvasData?.content]);

  // --------------------------------------------------------------------------
  // Renderização
  // --------------------------------------------------------------------------
  return (
    <MotionConfig reducedMotion="user">
      <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-white font-sans text-neutral-900 antialiased selection:bg-neutral-200 selection:text-neutral-900">
        {/* CABEÇALHO SUPERIOR */}
        <header className="relative z-30 flex shrink-0 items-center justify-between px-5 py-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={createNewChat}
              className="flex cursor-pointer items-center gap-2 rounded-full px-2 py-1 text-sm font-medium tracking-tight text-neutral-900 transition-colors hover:bg-neutral-100"
            >
              <span className="size-2 rounded-full bg-neutral-900" />
              <span>espaço.branco</span>
            </button>
          </div>

          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            {showExportButton && !settingsPageOpen && (
              <button
                type="button"
                onClick={handleExportDocument}
                title={t("app.exportTitle")}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
              >
                <Download className="size-3.5" />
                <span className="hidden sm:inline">{t("app.export")}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                soundEngine.play("canvas");
                setSettingsPageOpen(false);
                setCanvasOpen((v) => !v);
              }}
              title={canvasOpen && !settingsPageOpen ? t("app.closeCanvas") : t("app.openCanvas")}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                canvasOpen && !settingsPageOpen
                  ? "bg-neutral-900 text-white"
                  : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              )}
            >
              <PenLine className="size-3.5" />
              <span className="hidden sm:inline">Canvas</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.play("tap");
                setHistoryOpen(true);
              }}
              title={t("app.historyTooltip")}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
            >
              <History className="size-3.5" />
              <span className="hidden sm:inline">{t("app.history")}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                soundEngine.enabled = next;
                if (next) soundEngine.play("notify");
              }}
              title={soundEnabled ? "Silenciar efeitos sonoros" : "Ativar efeitos sonoros"}
              aria-label={soundEnabled ? "Silenciar efeitos sonoros" : "Ativar efeitos sonoros"}
              className={cn(
                "grid size-8 cursor-pointer place-items-center rounded-full transition-colors",
                soundEnabled
                  ? "text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900"
                  : "text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              )}
            >
              {soundEnabled ? (
                <Volume2 className="size-3.5" />
              ) : (
                <VolumeX className="size-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.play("tap");
                setSettingsSection("agents-skills");
                setSettingsPageOpen((v) => !v);
              }}
              title={t("app.settingsTooltip")}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                settingsPageOpen
                  ? "bg-neutral-900 text-white"
                  : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              )}
            >
              <Settings className="size-3.5" />
              <span className="hidden sm:inline">{t("app.settings")}</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotificationsOpen((v) => !v)}
                aria-label={t("app.notifCenter")}
                title={t("app.notifCenter")}
                className={cn(
                  "relative grid size-8 cursor-pointer place-items-center rounded-full transition-colors",
                  notificationsOpen
                    ? "bg-neutral-900 text-white"
                    : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
                )}
              >
                <Bell className="size-3.5" />
                {unreadNotificationsCount > 0 && !notificationsOpen && (
                  <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-neutral-900 px-1 text-[9px] font-bold text-white ring-2 ring-white">
                    {unreadNotificationsCount > 9 ? "9+" : unreadNotificationsCount}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {notificationsOpen && (
                  <>
                    <div className="fixed inset-0 z-30" onClick={() => setNotificationsOpen(false)} />
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.97 }}
                      transition={{ duration: 0.16 }}
                      className="absolute top-full right-0 z-40 mt-2 w-[min(340px,calc(100vw-2rem))] overflow-hidden rounded-3xl border border-neutral-200/90 bg-white shadow-[0_24px_48px_-14px_rgb(0_0_0/0.22)]"
                    >
                      <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-neutral-900">{t("app.notifications")}</span>
                          <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-600">
                            {notifications.length}
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          {notifications.length > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={handleMarkAllNotificationsRead}
                                title={t("app.markAllRead")}
                                className="grid size-6 cursor-pointer place-items-center rounded-full text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-800"
                              >
                                <CheckCheck className="size-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={handleClearNotifications}
                                title={t("app.clearNotifs")}
                                className="grid size-6 cursor-pointer place-items-center rounded-full text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-red-600"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setNotificationPrefsOpen((v) => !v)}
                            title={t("app.notifPrefs")}
                            aria-label={t("app.notifPrefs")}
                            aria-pressed={notificationPrefsOpen}
                            className={cn(
                              "grid size-6 cursor-pointer place-items-center rounded-full transition-colors",
                              notificationPrefsOpen
                                ? "bg-neutral-900 text-white"
                                : "text-neutral-400 hover:bg-neutral-100 hover:text-neutral-800"
                            )}
                          >
                            <Settings className="size-3.5" />
                          </button>
                        </div>
                      </div>

                      {notifications.length > 0 && !notificationPrefsOpen && (
                        <div className="flex gap-1 border-b border-neutral-100 bg-neutral-50/60 px-3 py-1.5 text-[11px]">
                          {[
                            { id: "all", label: "Todas" },
                            { id: "success", label: "Concluídas" },
                            { id: "alerts", label: "Alertas" },
                          ].map((tab) => (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setNotificationFilter(tab.id)}
                              className={cn(
                                "cursor-pointer rounded-full px-2.5 py-0.5 font-medium transition-colors",
                                notificationFilter === tab.id
                                  ? "bg-neutral-900 text-white"
                                  : "text-neutral-500 hover:bg-neutral-200/60 hover:text-neutral-900"
                              )}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>
                      )}

                      {notificationPrefsOpen ? (
                        <div className="max-h-80 overflow-y-auto px-4 py-3">
                          <p className="text-xs font-semibold text-neutral-900">{t("app.notifWhich")}</p>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-neutral-500">
                            “Central” mostra na lista e na tela. “Navegador” usa o aviso do sistema, só quando a aba está em segundo plano.
                          </p>

                          <div className="mt-2.5 rounded-2xl bg-neutral-50 px-3 py-2 text-[11px] text-neutral-600">
                            {browserNotifPermission === "unsupported" ? (
                              <span>{t("app.notifNoSystem")}</span>
                            ) : browserNotifPermission === "granted" ? (
                              <span className="text-emerald-700">{t("app.notifAllowed")}</span>
                            ) : browserNotifPermission === "denied" ? (
                              <span>{t("app.notifBlocked")}</span>
                            ) : (
                              <button
                                type="button"
                                onClick={requestBrowserNotifications}
                                className="cursor-pointer font-medium text-neutral-900 underline underline-offset-2"
                              >
                                Permitir avisos do navegador
                              </button>
                            )}
                          </div>

                          <ul className="mt-3 space-y-2.5">
                            {NOTIFICATION_CATEGORIES.map((cat) => {
                              const inAppOn = notificationPrefs.inApp[cat.id];
                              const browserOn = notificationPrefs.browser[cat.id];
                              const browserReady = browserNotifPermission === "granted";
                              return (
                                <li key={cat.id} className="rounded-2xl border border-neutral-100 p-3">
                                  <p className="text-xs font-semibold text-neutral-900">{cat.label}</p>
                                  <p className="mt-0.5 text-[11px] leading-relaxed text-neutral-500">{cat.description}</p>
                                  <div className="mt-2 flex gap-1.5 text-[11px] font-medium">
                                    <button
                                      type="button"
                                      aria-pressed={inAppOn}
                                      onClick={() => toggleNotificationPref("inApp", cat.id)}
                                      className={cn(
                                        "cursor-pointer rounded-full px-2.5 py-1 transition-colors",
                                        inAppOn ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-500 hover:bg-neutral-200"
                                      )}
                                    >
                                      Central {inAppOn ? "ligada" : "desligada"}
                                    </button>
                                    <button
                                      type="button"
                                      aria-pressed={browserOn}
                                      disabled={!browserReady}
                                      title={browserReady ? undefined : "Permita os avisos do navegador primeiro"}
                                      onClick={() => toggleNotificationPref("browser", cat.id)}
                                      className={cn(
                                        "rounded-full px-2.5 py-1 transition-colors",
                                        !browserReady
                                          ? "cursor-not-allowed bg-neutral-50 text-neutral-300"
                                          : browserOn
                                          ? "cursor-pointer bg-emerald-600 text-white"
                                          : "cursor-pointer bg-neutral-100 text-neutral-500 hover:bg-neutral-200"
                                      )}
                                    >
                                      Navegador {browserOn && browserReady ? "ligado" : "desligado"}
                                    </button>
                                  </div>
                                </li>
                              );
                            })}
                          </ul>

                          <p className="mt-3 text-[10.5px] leading-relaxed text-neutral-400">
                            {t("app.notif.notApplicable")} {notApplicableNotifications().join("; ")}.
                          </p>
                        </div>
                      ) : filteredNotifications.length === 0 ? (
                        <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
                          <div className="mb-2 grid size-9 place-items-center rounded-2xl bg-neutral-100 text-neutral-400">
                            <Bell className="size-4" />
                          </div>
                          <p className="text-xs font-medium text-neutral-600">
                            {notifications.length === 0
                              ? "Tudo tranquilo por aqui"
                              : t("app.notif.noneInFilter")}
                          </p>
                          <p className="mt-0.5 text-[11px] text-neutral-400">
                            {t("app.notif.emptyHint")}
                          </p>
                        </div>
                      ) : (
                        <ul className="max-h-64 divide-y divide-neutral-100 overflow-y-auto">
                          {filteredNotifications.map((n) => (
                            <li key={n.id}>
                              <button
                                type="button"
                                onClick={() => handleNotificationSelect(n)}
                                className={cn(
                                  "flex w-full cursor-pointer items-start gap-2.5 px-4 py-3 text-left transition-colors hover:bg-neutral-50",
                                  n.unread && "bg-neutral-50/80"
                                )}
                              >
                                <span className="mt-0.5">
                                  <ToastToneIcon tone={n.type} />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="truncate text-xs font-semibold text-neutral-900">
                                      {n.title}
                                    </span>
                                    <span className="shrink-0 text-[10px] text-neutral-400">
                                      {formatNotificationTime(n.at, "pt-BR")}
                                    </span>
                                  </div>
                                  {n.detail && (
                                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-neutral-500">
                                      {n.detail}
                                    </p>
                                  )}
                                </div>
                              </button>
                              {n.actions?.length > 0 && (
                                <div className="flex flex-wrap gap-2 px-4 pb-3">
                                  {n.actions.map((act) => (
                                    <button
                                      key={act.label}
                                      type="button"
                                      onClick={() => {
                                        setNotifications((prev) =>
                                          prev.map((x) => (x.id === n.id ? { ...x, actions: null } : x))
                                        );
                                        act.run();
                                      }}
                                      className="cursor-pointer rounded-full bg-neutral-900 px-3 py-1.5 text-[11px] font-medium text-white transition-opacity hover:opacity-90"
                                    >
                                      {act.label}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                      {notifications.length > 0 && !notificationPrefsOpen && (
                        <button
                          type="button"
                          onClick={() => {
                            setNotificationsPageOpen(true);
                            setNotificationsOpen(false);
                          }}
                          className="w-full cursor-pointer border-t border-neutral-100 px-4 py-2.5 text-center text-[11px] font-medium text-neutral-700 transition-colors hover:bg-neutral-50"
                        >
                          {t("notifPage.seeAll")}
                        </button>
                      )}
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {notificationsPageOpen && (
          <NotificationsPage
            notifications={notifications}
            onBack={() => setNotificationsPageOpen(false)}
            onOpen={handleNotificationSelect}
            onRunAction={handleRunNotificationAction}
            onMarkAllRead={handleMarkAllNotificationsRead}
            onClear={handleClearNotifications}
          />
        )}

        {/* PÁGINA DE CONFIGURAÇÕES */}
        {settingsPageOpen && (
          <SettingsView
            settingsSection={settingsSection}
            onChangeSection={setSettingsSection}
            agentsMd={agentsMd}
            onChangeAgentsMd={setAgentsMd}
            onResetAgentsMd={() => {
              setAgentsMd(DEFAULT_AGENTS_MD);
            }}
            enabledSkills={enabledSkills}
            onToggleSkill={(skill) =>
              setEnabledSkills((prev) => {
                const next = prev[skill.id] === false ? true : false;
                return { ...prev, [skill.id]: next };
              })
            }
            onExportAgentsBundle={handleExportAgentsBundle}
            chatsCount={chats.length}
            onSaveContextNow={() => {
              try {
                localStorage.setItem(STORAGE_KEYS.chats, JSON.stringify(sanitizeChatsForStorage(chats)));
              } catch {
                addNotification(t("app.notif.saveContextError"), "", "error");
              }
            }}
          />
        )}

        {/* Chat or Canvas, with the original document beside it when a reference asks for it. */}
        <div className={cn("flex min-h-0 flex-1", settingsPageOpen && "hidden")}>
        {/* CHAT PRINCIPAL / TELA INICIAL */}
        {!canvasOpen && !settingsPageOpen && (
          <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
            {!hasMessages ? (
              <div className="flex flex-1 flex-col items-center justify-center px-4 pb-10">
                <div className="mb-8 flex flex-col items-center text-center">
                  <div className="mb-6 flex size-11 items-center justify-center rounded-2xl border border-neutral-100 bg-neutral-50 shadow-sm">
                    <div className="size-2.5 rounded-full bg-neutral-900" />
                  </div>
                  <h1 className="mb-2.5 text-3xl font-light tracking-tight text-neutral-900 sm:text-5xl">
                    {t("app.welcomeTitle")}
                  </h1>
                  <p className="max-w-md text-sm font-light leading-relaxed text-neutral-500 sm:text-base">
                    {t("app.welcomeBody")}
                  </p>
                </div>

                <AIComposer
                  onSubmit={handleSendMainMessage}
                  onStop={handleStopGenerating}
                  isGenerating={isGenerating}
                />
              </div>
            ) : (
              <>
                <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-6 sm:px-6" style={{ contain: "content" }}>
                  <div className="mx-auto max-w-[740px] space-y-6">
                    {activeChat.messages.map((msg) => (
                      <ChatMessageBubble
                        key={msg.id}
                        message={msg}
                        onOpenInCanvas={handleOpenMessageInCanvas}
                        onOpenAttachment={handleOpenAttachment}
                        onDismissCanvasPrompt={handleDismissCanvasPrompt}
                        onChooseWorkbookMode={handleChooseWorkbookMode}
                        onResumeResearch={handleResumeResearch}
                        onCancelResearch={handleCancelResearch}
                        onAppAction={decideAppAction}
                        onAgentAction={handleAgentAction}
                        onCopy={handleCopyText}
                        onSpeak={handleSpeakText}
                        speakingId={speakingId}
                        loadingTtsId={loadingTtsId}
                        onEditCommand={handleEditMainCommand}
                        isGenerating={isGenerating}
                      />
                    ))}

                    {isGenerating && (
                      <div className="flex items-center gap-2 text-xs text-neutral-400">
                        <span className="size-2 animate-pulse rounded-full bg-neutral-900" />
                        <span>{agentLiveStatus || "Escrevendo…"}</span>
                      </div>
                    )}
                    {isGenerating && liveResearchSteps.length > 0 && (
                      <ToolCallsSection toolCalls={liveResearchSteps} defaultExpanded />
                    )}
                    <div ref={messagesEndRef} />
                  </div>
                </div>

                <div className="shrink-0 bg-white px-4 pt-2 pb-5">
                  <AIComposer
                    onSubmit={handleSendMainMessage}
                    onStop={handleStopGenerating}
                    isGenerating={isGenerating}
                  />
                </div>
              </>
            )}
          </main>
        )}

        {/* MODO CANVAS */}
        {canvasOpen && !settingsPageOpen && (
          <section className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-white">
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-neutral-100 px-5 py-2.5 sm:px-8">
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 rounded-full bg-neutral-100 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setCanvasTab("preview")}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 font-medium transition-colors",
                      canvasTab === "preview"
                        ? "bg-white text-neutral-900 shadow-xs"
                        : "text-neutral-500 hover:text-neutral-900"
                    )}
                  >
                    <Eye className="size-3.5" />
                    Preview
                  </button>
                  {!isWorkbookCanvas && (
                  <button
                    type="button"
                    onClick={() => setCanvasTab("editor")}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 font-medium transition-colors",
                      canvasTab === "editor"
                        ? "bg-white text-neutral-900 shadow-xs"
                        : "text-neutral-500 hover:text-neutral-900"
                    )}
                  >
                    <PenLine className="size-3.5" />
                    Editor
                  </button>
                  )}
                </div>

                {canvasTab === "editor" && hasSpreadsheetTables && (
                  <div className="flex items-center gap-1 rounded-full bg-neutral-100 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setCanvasEditorView("sheet")}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 font-medium transition-colors",
                        canvasEditorView === "sheet"
                          ? "bg-white text-neutral-900 shadow-xs"
                          : "text-neutral-500 hover:text-neutral-900"
                      )}
                    >
                      <Table2 className="size-3.5" />
                      Planilha
                    </button>
                    <button
                      type="button"
                      onClick={() => setCanvasEditorView("markdown")}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 font-medium transition-colors",
                        canvasEditorView === "markdown"
                          ? "bg-white text-neutral-900 shadow-xs"
                          : "text-neutral-500 hover:text-neutral-900"
                      )}
                    >
                      <FileText className="size-3.5" />
                      Markdown
                    </button>
                  </div>
                )}

                {activeChat?.canvasData?.mode !== "image" && (
                  <div className="relative">
                    <button
                      type="button"
                      disabled={isApplyingQuickAction}
                      onClick={() => setQuickActionsOpen((v) => !v)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900 disabled:opacity-50"
                    >
                      {isApplyingQuickAction ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="size-3.5" />
                      )}
                      <span className="hidden sm:inline">{t("app.quickActions")}</span>
                    </button>

                    <AnimatePresence>
                      {quickActionsOpen && (
                        <>
                          <div className="fixed inset-0 z-30" onClick={() => setQuickActionsOpen(false)} />
                          <motion.div
                            initial={{ opacity: 0, y: 6, scale: 0.97 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 6, scale: 0.97 }}
                            transition={{ duration: 0.15 }}
                            className="absolute top-full left-0 z-40 mt-2 w-60 rounded-2xl border border-neutral-200/90 bg-white p-1.5 shadow-xl"
                          >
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
                          </motion.div>
                        </>
                      )}
                    </AnimatePresence>
                  </div>
                )}

                {activeChat?.canvasData?.mode !== "image" && (
                  <button
                    type="button"
                    aria-pressed={compareOpen}
                    onClick={() => setCompareOpen((v) => !v)}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                      compareOpen
                        ? "bg-neutral-900 text-white"
                        : "border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900"
                    )}
                  >
                    <GitCompare className="size-3.5" />
                    <span className="hidden sm:inline">{t("app.compare")}</span>
                  </button>
                )}

                {/* Not over a workbook or an image: the table would take their place. */}
                {!["image", "workbook"].includes(activeChat?.canvasData?.mode) && (
                  <button
                    type="button"
                    onClick={() => setExtractChatId(activeChatId)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
                  >
                    <FileSearch className="size-3.5" />
                    <span className="hidden sm:inline">{t("extract.button")}</span>
                  </button>
                )}

                {activeChat?.canvasData?.mode !== "image" &&
                  Boolean(activeChat?.canvasData?.content?.trim()) && (
                    <button
                      type="button"
                      onClick={handleCopyCanvasDocument}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
                    >
                      <Copy className="size-3.5" />
                      <span className="hidden sm:inline">{t("canvas.copy")}</span>
                    </button>
                  )}

                {activeChat?.canvasData?.mode !== "image" &&
                  Boolean(activeChat?.canvasData?.content?.trim()) && (
                    <button
                      type="button"
                      onClick={() =>
                        handleSpeakText(
                          "canvas-doc",
                          `${activeChat.canvasData.title || ""}. ${activeChat.canvasData.content || ""}`
                        )
                      }
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                        speakingId === "canvas-doc"
                          ? "bg-neutral-900 text-white"
                          : "border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900"
                      )}
                    >
                      {loadingTtsId === "canvas-doc" ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : speakingId === "canvas-doc" ? (
                        <Square className="size-3 fill-current" />
                      ) : (
                        <Volume2 className="size-3.5" />
                      )}
                      <span className="hidden sm:inline">
                        {speakingId === "canvas-doc" ? t("app.stop") : t("app.listen")}
                      </span>
                    </button>
                  )}
              </div>

              <div className="flex items-center gap-2 text-xs text-neutral-400">
                <span>
                  {canvasWordCount > 0 ? `${canvasWordCount} palavras` : "Folha em branco"}
                </span>
              </div>
            </div>

            {compareOpen && activeChat?.canvasData?.mode !== "image" && (
              <div className="max-h-[55dvh] shrink-0 overflow-y-auto border-b border-neutral-100 bg-neutral-50/60 px-5 py-4 sm:px-8">
                <div className="mb-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setCompareOpen(false)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900"
                  >
                    <X className="size-3.5" />
                    {t("app.close")}
                  </button>
                </div>
                <CanvasComparePanel
                  chatId={activeChatId}
                  canvasData={activeChat?.canvasData}
                  onUpdateCanvasData={handleUpdateCanvasData}
                  onSaveVersion={handleSaveCanvasVersion}
                />
              </div>
            )}

            <div
              className={cn(
                "min-h-0 flex-1",
                isSpreadsheetCanvas
                  ? "w-full overflow-hidden p-0"
                  : "overflow-y-auto px-4 py-8 sm:px-8 sm:py-12"
              )}
              style={{ contain: "content" }}
            >
              <CanvasDocumentView
                canvasChatId={activeChatId}
                canvasData={activeChat?.canvasData}
                canvasTab={canvasTab}
                isPureTextCanvas={isPureTextCanvas}
                isSpreadsheetCanvas={isSpreadsheetCanvas}
                spreadsheetEditable={spreadsheetEditable}
                onUpdateCanvasData={handleUpdateCanvasData}
                onOpenOriginal={handleOpenOriginal}
              />
            </div>

            <div
              style={
                canvasWidgetPos
                  ? {
                      left: `${clampCanvasWidgetPos(canvasWidgetPos.x, canvasWidgetPos.y, canvasChatOpen).x}px`,
                      top: `${clampCanvasWidgetPos(canvasWidgetPos.x, canvasWidgetPos.y, canvasChatOpen).y}px`,
                    }
                  : undefined
              }
              className={cn(
                "pointer-events-none fixed z-40 flex flex-col",
                !canvasWidgetPos && "inset-x-4 bottom-5 items-end sm:inset-x-auto sm:right-6 sm:bottom-6",
                !canvasWidgetPos && originalOpen && "lg:right-[calc(52%+1.5rem)]"
              )}
            >
              <AnimatePresence mode="wait">
                {canvasChatOpen ? (
                  <motion.div
                    key="canvas-chat-panel"
                    initial={{ opacity: 0, scale: 0.94, y: 10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.94, y: 10 }}
                    transition={{ type: "spring", stiffness: 520, damping: 36 }}
                    className={cn(
                      "pointer-events-auto flex w-full max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-3xl border border-neutral-200/90 bg-white shadow-[0_20px_50px_-15px_rgb(0_0_0/0.22)] will-change-transform sm:w-[520px]",
                      originalOpen && "lg:max-w-[calc(48vw-3rem)]"
                    )}
                  >
                    <div
                      onPointerDown={handleWidgetPointerDown}
                      onPointerMove={(e) => handleWidgetPointerMove(e, true)}
                      onPointerUp={handleWidgetPointerUp}
                      className="flex cursor-grab touch-none items-center justify-end px-3 pt-2.5 pb-1 select-none active:cursor-grabbing"
                    >
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => setCanvasChatOpen(false)}
                        aria-label={t("app.minimizeCanvasChat")}
                        className="grid size-7 cursor-pointer place-items-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
                      >
                        <X className="size-4" />
                      </button>
                    </div>

                    <div className="max-h-[min(64dvh,480px)] min-h-[240px] space-y-2.5 overflow-y-auto px-4 py-3.5 text-xs">
                      {(activeChat?.canvasMessages || []).length === 0 && !isCanvasGenerating && (
                        <div className="flex h-[200px] flex-col items-center justify-center text-center text-neutral-400">
                          <Sparkles className="mb-2 size-4 text-neutral-300" />
                          <p className="text-[11.5px] font-medium text-neutral-500">
                            Assistente do Canvas pronto
                          </p>
                          <p className="mt-0.5 max-w-[260px] text-[10.5px] text-neutral-400">
                            {t("app.canvasAskHint")}
                          </p>
                        </div>
                      )}
                      {(activeChat?.canvasMessages || []).map((cm) => (
                        <div
                          key={cm.id}
                          className={cn(
                            "group flex flex-col",
                            cm.role === "user" ? "items-end" : "items-start"
                          )}
                        >
                          {editingCanvasMsgId === cm.id ? (
                            <div className="w-full rounded-2xl border border-neutral-300 bg-white p-2.5 shadow-xs">
                              <textarea
                                autoFocus
                                rows={2}
                                value={editingCanvasDraft}
                                onChange={(e) => setEditingCanvasDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" && !e.shiftKey) {
                                    e.preventDefault();
                                    handleEditCanvasCommand(cm.id, editingCanvasDraft);
                                  } else if (e.key === "Escape") {
                                    setEditingCanvasMsgId(null);
                                  }
                                }}
                                className="w-full resize-none bg-transparent text-xs leading-relaxed text-neutral-900 outline-none"
                              />
                              <div className="mt-1.5 flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingCanvasMsgId(null)}
                                  className="cursor-pointer rounded-full px-2 py-0.5 text-[11px] text-neutral-500 hover:bg-neutral-100"
                                >
                                  Cancelar
                                </button>
                                <button
                                  type="button"
                                  disabled={!editingCanvasDraft.trim()}
                                  onClick={() => handleEditCanvasCommand(cm.id, editingCanvasDraft)}
                                  className="cursor-pointer rounded-full bg-neutral-900 px-2.5 py-0.5 text-[11px] font-medium text-white disabled:opacity-40"
                                >
                                  {t("app.save")}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div
                                className={cn(
                                  "rounded-2xl px-3 py-2 leading-relaxed",
                                  cm.role === "user"
                                    ? "ml-6 bg-neutral-100 text-neutral-900"
                                    : "mr-6 bg-neutral-50 text-neutral-700"
                                )}
                              >
                                {cm.role === "user" ? (
                                  cm.text
                                ) : (
                                  <CanvasChatAnswer
                                    text={cm.text}
                                    sources={cm.sources}
                                    documentKey={canvasChatDocumentKey}
                                    onOpenOriginal={handleOpenOriginal}
                                  />
                                )}
                              </div>
                              {cm.role === "user" && (
                                <button
                                  type="button"
                                  disabled={isCanvasGenerating}
                                  onClick={() => {
                                    setEditingCanvasMsgId(cm.id);
                                    setEditingCanvasDraft(cm.text);
                                  }}
                                  className="mt-0.5 mr-1 inline-flex cursor-pointer items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] text-neutral-400 opacity-70 transition-opacity hover:bg-neutral-100 hover:text-neutral-800 group-hover:opacity-100 disabled:opacity-40"
                                >
                                  <Edit3 className="size-2.5" />
                                  {t("app.edit")}
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      ))}
                      {isCanvasGenerating && (
                        <div className="flex items-center gap-1.5 text-[11px] text-neutral-400">
                          <Loader2 className="size-3 animate-spin text-neutral-600" />
                          <span>{t("app.updatingDoc")}</span>
                        </div>
                      )}
                      <div ref={canvasChatEndRef} />
                    </div>

                    <div className="p-2">
                      <AIComposer
                        compact
                        placeholderOverride={t("app.canvasPlaceholder")}
                        onSubmit={handleSendCanvasMessage}
                        onStop={handleStopCanvasGenerating}
                        isGenerating={isCanvasGenerating}
                      />
                    </div>
                  </motion.div>
                ) : (
                  <motion.button
                    key="canvas-chat-fab"
                    type="button"
                    onPointerDown={handleWidgetPointerDown}
                    onPointerMove={(e) => handleWidgetPointerMove(e, false)}
                    onPointerUp={handleWidgetPointerUp}
                    onClick={() => {
                      if (!fabDraggedRef.current) setCanvasChatOpen(true);
                    }}
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.85 }}
                    transition={{ type: "spring", stiffness: 460, damping: 30 }}
                    aria-label={t("app.openCanvasChat")}
                    title={t("app.openCanvasChatTitle")}
                    className="pointer-events-auto grid size-14 cursor-grab touch-none place-items-center rounded-full bg-neutral-900 text-white shadow-[0_14px_34px_-8px_rgb(0_0_0/0.38)] transition-transform duration-150 select-none hover:scale-105 active:scale-95 active:cursor-grabbing sm:size-16"
                  >
                    <MessageSquare className="size-6 sm:size-7" />
                  </motion.button>
                )}
              </AnimatePresence>
            </div>
          </section>
        )}
        {originalOpen && (
          <OriginalDocumentPanel target={originalTarget} onClose={handleCloseOriginal} />
        )}
        {extractChatId && (
          <ExtractFieldsPanel
            hidden={originalOpen}
            onApply={handleApplyExtraction}
            onOpenOriginal={handleOpenOriginal}
            onClose={() => setExtractChatId(null)}
          />
        )}
        </div>

        {/* GAVETA LATERAL DE HISTÓRICO */}
        <AnimatePresence>
          {historyOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                onClick={() => setHistoryOpen(false)}
                className="fixed inset-0 z-40 bg-black/20"
              />
              <motion.aside
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
                transition={{ type: "spring", stiffness: 480, damping: 40 }}
                className="fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col border-l border-neutral-200 bg-white shadow-2xl will-change-transform"
              >
                <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-4">
                  <h2 className="text-sm font-semibold text-neutral-900">{t("app.historyTitle")}</h2>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={createNewChat}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-neutral-900 px-3 py-1 text-xs font-medium text-white transition-opacity hover:opacity-90"
                    >
                      <Plus className="size-3.5" />
                      Nova
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryOpen(false)}
                      aria-label={t("app.closeHistory")}
                      className="grid size-7 cursor-pointer place-items-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-3 border-b border-neutral-100 px-5 py-3">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-neutral-400" />
                    <input
                      type="text"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder={t("app.searchConversations")}
                      className="w-full rounded-full bg-neutral-100 py-1.5 pr-3 pl-8 text-xs text-neutral-800 placeholder-neutral-400 outline-none focus:ring-1 focus:ring-neutral-300"
                    />
                  </div>

                  <div className="flex gap-1 rounded-full bg-neutral-100 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setHistoryTab("active")}
                      className={cn(
                        "flex-1 cursor-pointer rounded-full py-1 font-medium transition-colors",
                        historyTab === "active"
                          ? "bg-white text-neutral-900 shadow-xs"
                          : "text-neutral-500 hover:text-neutral-900"
                      )}
                    >
                      Conversas
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryTab("archived")}
                      className={cn(
                        "flex-1 cursor-pointer rounded-full py-1 font-medium transition-colors",
                        historyTab === "archived"
                          ? "bg-white text-neutral-900 shadow-xs"
                          : "text-neutral-500 hover:text-neutral-900"
                      )}
                    >
                      Arquivados
                    </button>
                  </div>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto p-3">
                  {filteredChats.length === 0 ? (
                    <p className="py-10 text-center text-xs text-neutral-400">
                      {historyTab === "archived"
                        ? "Nenhuma conversa arquivada."
                        : "Nenhuma conversa encontrada."}
                    </p>
                  ) : (
                    <ul className="space-y-1">
                      {filteredChats.map((chat) => {
                        const isActive = chat.id === activeChat?.id;
                        const isEditing = editingChatId === chat.id;
                        return (
                          <li
                            key={chat.id}
                            className={cn(
                              "group flex items-center justify-between gap-2 rounded-2xl px-3 py-2.5 text-xs transition-colors",
                              isActive
                                ? "bg-neutral-100 font-medium text-neutral-900"
                                : "text-neutral-700 hover:bg-neutral-50"
                            )}
                          >
                            {isEditing ? (
                              <input
                                autoFocus
                                value={editingTitleValue}
                                onChange={(e) => setEditingTitleValue(e.target.value)}
                                onBlur={() => handleRenameChat(chat.id, editingTitleValue)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") handleRenameChat(chat.id, editingTitleValue);
                                  else if (e.key === "Escape") setEditingChatId(null);
                                }}
                                className="flex-1 rounded-lg border border-neutral-300 bg-white px-2 py-1 text-xs outline-none"
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveChatId(chat.id);
                                  setSettingsPageOpen(false);
                                  setHistoryOpen(false);
                                }}
                                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                              >
                                <MessageSquare className="size-3.5 shrink-0 text-neutral-400" />
                                <span className="truncate">{chat.title}</span>
                              </button>
                            )}

                            {!isEditing && (
                              <div className="flex shrink-0 items-center gap-0.5 opacity-80 transition-opacity group-hover:opacity-100">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingChatId(chat.id);
                                    setEditingTitleValue(chat.title);
                                  }}
                                  title={t("app.editTitle")}
                                  className="grid size-6 cursor-pointer place-items-center rounded-full text-neutral-400 hover:bg-white hover:text-neutral-900"
                                >
                                  <Edit3 className="size-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleArchiveChat(chat.id)}
                                  title={chat.archived ? "Restaurar" : "Arquivar"}
                                  className="grid size-6 cursor-pointer place-items-center rounded-full text-neutral-400 hover:bg-white hover:text-neutral-900"
                                >
                                  {chat.archived ? (
                                    <ArchiveRestore className="size-3" />
                                  ) : (
                                    <Archive className="size-3" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteChat(chat.id)}
                                  title={t("app.delete")}
                                  className="grid size-6 cursor-pointer place-items-center rounded-full text-neutral-400 hover:bg-white hover:text-red-600"
                                >
                                  <Trash2 className="size-3" />
                                </button>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </motion.aside>
            </>
          )}
        </AnimatePresence>

        {/* SISTEMA DE NOTIFICAÇÕES EMPILHADAS */}
        <ToastContainer />
      </div>
    </MotionConfig>
  );
}


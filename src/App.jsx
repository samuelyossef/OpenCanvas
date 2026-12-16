
import React, {
  memo,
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
  GitCompare,
  Bell,
  CheckCircle2,
  AlertTriangle,
  Info,
  CheckCheck,
} from "lucide-react";

import { AIComposer } from "./components/AIComposer";
import { CanvasDocumentView } from "./components/CanvasDocumentView";
import { ChatMessageBubble } from "./components/ChatMessageBubble";
import CanvasComparePanel from "./components/CanvasComparePanel";
import { SettingsView } from "./components/SettingsView";
import { CANVAS_QUICK_ACTIONS, GEMINI_CONTENT_RULES, NANO_BANANA_MODELS, STORAGE_KEYS } from "./config/constants";
import { ToastContainer, ToastToneIcon, soundEngine, toastStore, useToasts } from "./lib/notifications";
import {
  NOT_APPLICABLE_NOTIFICATIONS,
  NOTIFICATION_CATEGORIES,
  defaultCategoryFor,
  loadNotificationPrefs,
  saveNotificationPrefs,
  shouldSendBrowserNotification,
  shouldShowInApp,
} from "./lib/notificationPrefs";
import { getDefaultChatModel, getDefaultImageModel, isDecisionsEnabled } from "./config/modelPrefs";
import { cn, createEmptyChat, extractDocumentTitle, getFileDescriptor, isDocumentWorthy, isTaskRequest, sanitizeChatsForStorage } from "./lib/utils";
import { buildTabularPreview } from "./lib/dataParsers.js";
import { shouldGenerateImage } from "./lib/intentRouting.js";
import { hasCanvasChart, hasCanvasTables } from "./lib/canvasSpreadsheet";
import { extractFileText } from "./lib/fileExtraction";
import {
  WORKBOOK_MIME_TYPE,
  contentFromWorkbookBytes,
  isWorkbookFile,
  summarizeWorkbook,
  toXlsxBytes,
  workbookExportName,
  workbookTitleFromName,
} from "./lib/canvasWorkbook";
import { downloadWorkbookBytes, getWorkbookBytes, saveWorkbookBytes } from "./lib/workbookStore";
import { AGENT_SKILLS, DEFAULT_AGENTS_MD, GOOGLE_MCP_SERVERS } from "./mcp/googleMcp";
import { callGeminiDecisionsAPI, callGeminiStructuredCanvasAction, callGeminiTTSAPI, callGeminiTextAPI, callNanoBananaImageAPI, generateImageWithOpenRouter } from "./services/gemini";
import { GeminiBusyError, GeminiQuotaError } from "./services/geminiQuota";
import { getOpenRouterApiKey } from "./config/apiKey";
import { getFunctionPrefs } from "./config/openrouterPrefs";

// ============================================================================
// 7. COMPONENTE RAIZ DA APLICAÇÃO (App)
// ============================================================================

export function App() {
  // --------------------------------------------------------------------------
  // Estados Principais de Conversas, Canvas, Configurações e Agentes
  // --------------------------------------------------------------------------
  const [chats, setChats] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.chats) || "null");
      if (Array.isArray(saved) && saved.length > 0) return saved;
    } catch {
      // ignora erro de leitura do localStorage
    }
    return [createEmptyChat("chat-default", "Nova conversa")];
  });

  const [activeChatId, setActiveChatId] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.chats) || "null");
      if (Array.isArray(saved) && saved.length > 0) return saved[0].id;
    } catch {
      // ignora erro
    }
    return "chat-default";
  });

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyTab, setHistoryTab] = useState("active");
  const [historySearch, setHistorySearch] = useState("");
  const [editingChatId, setEditingChatId] = useState(null);
  const [editingTitleValue, setEditingTitleValue] = useState("");

  const [canvasOpen, setCanvasOpen] = useState(false);
  const [canvasTab, setCanvasTab] = useState("preview");
  const [canvasEditorView, setCanvasEditorView] = useState("sheet");
  const [canvasChatOpen, setCanvasChatOpen] = useState(false);
  const [canvasWidgetPos, setCanvasWidgetPos] = useState(null);
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [isApplyingQuickAction, setIsApplyingQuickAction] = useState(false);
  const [editingCanvasMsgId, setEditingCanvasMsgId] = useState(null);
  const [editingCanvasDraft, setEditingCanvasDraft] = useState("");

  const [settingsPageOpen, setSettingsPageOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState("agents-skills");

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
      // ignora erro
    }
    return {
      gemini_dev_expert: true,
      research_agent: true,
      data_analyst: true,
      editorial_writer: true,
    };
  });

  const [mcpEnabledApps, setMcpEnabledApps] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.mcpApps) || "null");
      if (saved && typeof saved === "object") {
        return { geminiDocs: true, ...saved };
      }
    } catch {
      // ignora erro
    }
    return {
      geminiDocs: true,
      drive: true,
      gmail: true,
      calendar: true,
      docs: true,
      sheets: true,
    };
  });

  const [mcpConfig, setMcpConfig] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.mcpConfig) || "null");
      if (saved && typeof saved === "object") {
        return {
          googleAccount: null,
          oauthClientId: "",
          customEndpoint: "",
          autoApproveWrites: false,
          ...saved,
        };
      }
    } catch {
      // ignora erro
    }
    return {
      googleAccount: null,
      oauthClientId: "",
      customEndpoint: "",
      autoApproveWrites: false,
    };
  });

  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);
  const [pendingToolApproval, setPendingToolApproval] = useState(null);

  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.soundEnabled);
      if (raw !== null) return raw === "true";
    } catch {
      // ignora erro
    }
    return true;
  });

  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notificationFilter, setNotificationFilter] = useState("all");
  const [notificationPrefs, setNotificationPrefs] = useState(() => loadNotificationPrefs(window.localStorage));
  const [notificationPrefsOpen, setNotificationPrefsOpen] = useState(false);
  const [browserNotifPermission, setBrowserNotifPermission] = useState(() =>
    typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported"
  );

  const [isGenerating, setIsGenerating] = useState(false);
  const [isCanvasGenerating, setIsCanvasGenerating] = useState(false);
  const [agentLiveStatus, setAgentLiveStatus] = useState("");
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

  const latestMcpStateRef = useRef({ mcpEnabledApps, mcpConfig, agentsMd, enabledSkills });
  latestMcpStateRef.current = { mcpEnabledApps, mcpConfig, agentsMd, enabledSkills };

  // Prompt base estático memoizado antes dos callbacks que o utilizam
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
      // ignora erro
    }
  }, [soundEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.chats, JSON.stringify(sanitizeChatsForStorage(chats)));
    } catch {
      // ignora erro de quota
    }
  }, [chats]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.mcpApps, JSON.stringify(mcpEnabledApps));
    } catch {
      // ignora erro
    }
  }, [mcpEnabledApps]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.mcpConfig, JSON.stringify(mcpConfig));
    } catch {
      // ignora erro
    }
  }, [mcpConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.agentsMd, agentsMd);
    } catch {
      // ignora erro
    }
  }, [agentsMd]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.skillsConfig, JSON.stringify(enabledSkills));
    } catch {
      // ignora erro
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
  // Notificações, Cópia, Áudio TTS e Login Google Workspace MCP
  // --------------------------------------------------------------------------
  useEffect(() => {
    saveNotificationPrefs(window.localStorage, notificationPrefs);
  }, [notificationPrefs]);

  const addNotification = useCallback(
    (title, detail = "", type = "message", actionTarget = null, category = null, actions = null) => {
      const cat = category || defaultCategoryFor(type);
      const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
      const permission =
        typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported";

      if (shouldShowInApp(notificationPrefs, cat)) {
        const now = new Date();
        const time = now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
        setNotifications((prev) => [
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            title,
            detail,
            time,
            type,
            category: cat,
            unread: true,
            actionTarget,
            actions,
          },
          ...prev.slice(0, 29),
        ]);
        soundEngine.play("notify");
        // Respostas concluídas com a aba aberta só entram na central, sem aviso na tela.
        const showToast = !(cat === "responses" && !hidden);
        if (showToast) {
          const toastBody = detail ? `${title} · ${detail}` : title;
          if (type === "success") toast.success(toastBody);
          else if (type === "warning") toast.warning(toastBody);
          else if (type === "error") toast.error(toastBody);
          else toast.message(toastBody);
        }
      }

      // Aviso do sistema só com a aba oculta, permissão concedida e categoria ligada. Nada sai do navegador.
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
    toast.message("Central de notificações limpa");
  }, [toast]);

  const handleNotificationSelect = useCallback((item) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === item.id ? { ...n, unread: false } : n))
    );
    if (item.actionTarget === "settings-mcp") {
      setSettingsSection("google-mcp");
      setSettingsPageOpen(true);
      setCanvasOpen(false);
      setNotificationsOpen(false);
    } else if (item.actionTarget === "canvas") {
      setSettingsPageOpen(false);
      setCanvasOpen(true);
      setNotificationsOpen(false);
    }
  }, []);

  const requestToolApproval = useCallback(
    ({ toolName, args }) =>
      new Promise((resolve) => {
        addNotification("Pedido de permissão", `${toolName} aguarda sua aprovação`, "warning", null, "permissions");
        setPendingToolApproval({
          toolName,
          args,
          resolve: (decision) => {
            setPendingToolApproval(null);
            resolve(Boolean(decision));
          },
        });
      }),
    [addNotification]
  );

  const handleCopyText = useCallback(
    (text) => {
      if (!text) return;
      navigator.clipboard?.writeText(text);
      addNotification("Copiado", "Conteúdo copiado para a área de transferência", "success");
    },
    [addNotification]
  );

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
        addNotification("Erro na leitura por voz", err?.message || "Falha no áudio", "error");
      }
    },
    [speakingId, handleStopAudio, addNotification]
  );

  const completeGoogleAccountSession = useCallback(
    (accountPayload) => {
      setMcpConfig((prev) => ({
        ...prev,
        googleAccount: accountPayload,
        accessToken: accountPayload.accessToken || prev.accessToken || "",
      }));
      setMcpEnabledApps((prev) => ({
        geminiDocs: true,
        drive: prev.drive ?? true,
        gmail: prev.gmail ?? true,
        calendar: prev.calendar ?? true,
        docs: prev.docs ?? true,
        sheets: prev.sheets ?? true,
      }));
      setIsConnectingGoogle(false);
      addNotification(
        "Conta Google conectada",
        `${accountPayload.email} vinculada ao Google Workspace MCP`,
        "success"
      );
    },
    [addNotification]
  );

  const handleStartGoogleAccountLogin = useCallback(() => {
    setIsConnectingGoogle(true);
    const clientId = (mcpConfig.oauthClientId || "").trim();

    const failGoogleLogin = () => {
      setIsConnectingGoogle(false);
      addNotification("Login Google indisponível", "Não foi possível carregar o Google. Tente novamente.", "error");
    };

    if (clientId && typeof window !== "undefined") {
      const launchOAuth = () => {
        try {
          if (window.google?.accounts?.oauth2?.initTokenClient) {
            const tokenClient = window.google.accounts.oauth2.initTokenClient({
              client_id: clientId,
              scope: [
                "https://www.googleapis.com/auth/userinfo.email",
                "https://www.googleapis.com/auth/userinfo.profile",
                "https://www.googleapis.com/auth/drive.readonly",
                "https://www.googleapis.com/auth/gmail.readonly",
                "https://www.googleapis.com/auth/gmail.compose",
                "https://www.googleapis.com/auth/calendar.events",
              ].join(" "),
              callback: async (tokenResponse) => {
                if (tokenResponse?.error || !tokenResponse?.access_token) {
                  setIsConnectingGoogle(false);
                  addNotification(
                    "Login Google cancelado",
                    tokenResponse?.error_description || "Não foi possível obter autorização",
                    "warning"
                  );
                  return;
                }
                let profile = {
                  name: "Conta Google",
                  email: "usuario@gmail.com",
                  picture: "",
                };
                try {
                  const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
                    headers: { Authorization: `Bearer ${tokenResponse.access_token}` },
                  });
                  if (userRes.ok) {
                    const info = await userRes.json();
                    profile = {
                      name: info.name || info.email || "Conta Google",
                      email: info.email || "usuario@gmail.com",
                      picture: info.picture || "",
                    };
                  }
                } catch {
                  // mantém perfil padrão se userinfo não responder
                }
                completeGoogleAccountSession({
                  ...profile,
                  accessToken: tokenResponse.access_token,
                  connectedAt: new Date().toISOString(),
                });
              },
            });
            tokenClient.requestAccessToken({ prompt: "consent" });
            return;
          }
        } catch {
          // fallback abaixo caso GSI não esteja carregado
        }
        failGoogleLogin();
      };

      if (window.google?.accounts?.oauth2) {
        launchOAuth();
        return;
      }

      const existingScript = document.getElementById("google-gsi-client-script");
      if (!existingScript) {
        const script = document.createElement("script");
        script.id = "google-gsi-client-script";
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.defer = true;
        script.onload = launchOAuth;
        script.onerror = () => {
          script.remove();
          failGoogleLogin();
        };
        document.body.appendChild(script);
        return;
      }
      failGoogleLogin();
      return;
    }

    window.setTimeout(() => {
      completeGoogleAccountSession({
        name: "Conta Google",
        email: "usuario.google@gmail.com",
        picture: "",
        accessToken: `demo_oauth_${Date.now()}`,
        connectedAt: new Date().toISOString(),
      });
    }, 260);
  }, [mcpConfig.oauthClientId, completeGoogleAccountSession, addNotification]);

  const handleDisconnectGoogleAccount = useCallback(() => {
    setMcpConfig((prev) => ({
      ...prev,
      googleAccount: null,
      accessToken: "",
    }));
    addNotification("Conta Google desconectada", "Workspace MCP pausado", "message");
  }, [addNotification]);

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
        text: "Conversa excluída",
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

  const handleOpenMessageInCanvas = useCallback(
    (message) => {
      soundEngine.play("canvas");
      const currentChat = latestChatRef.current;
      setSettingsPageOpen(false);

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
    [updateChatById]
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

  // Planilha anexada: guarda o arquivo, mostra o resumo e pergunta se o usuário quer visualizar ou editar.
  const offerWorkbookChoice = useCallback(
    async (file, chatId) => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const workbookId = `wb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      await saveWorkbookBytes(workbookId, bytes);
      let summaryText;
      try {
        summaryText = summarizeWorkbook(bytes).text;
      } catch {
        summaryText = `Não consegui ler "${file.name}" como planilha. O texto segue para a conversa.`;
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

  // Escolha "Visualizar" (somente leitura) ou "Editar no Canvas" (editável, com exportação .xlsx).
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
          text: `Não consegui abrir "${choice.workbookName}": ${err.message}.`,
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
        addNotification("Documento vazio", "Adicione ou gere um texto antes de aplicar ações", "warning");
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
          },
        }));

        addNotification(actionItem.label, result.summaryOfChanges || "Documento atualizado", "success");
      } catch (err) {
        addNotification("Erro na ação rápida", err?.message || "Falha ao processar", "error");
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
          addNotification("Planilha exportada", "Arquivo .xlsx salvo", "success");
        })
        .catch((err) => toastStore.add({ text: `Não consegui exportar: ${err.message}.`, tone: "error", duration: 6000 }));
      return;
    }

    let title = canvasData?.title || "";
    let body = canvasData?.content || "";

    if (!body.trim()) {
      const lastDocMsg = [...(currentChat?.messages || [])]
        .reverse()
        .find((m) => m.role === "assistant" && m.text);
      if (!lastDocMsg) {
        addNotification("Nada para exportar", "Gere ou escreva um conteúdo primeiro", "warning");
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
      setAgentLiveStatus("Analisando intenção…");

      const { mcpEnabledApps: curMcpApps, mcpConfig: curMcpCfg, agentsMd: curAgentsMd, enabledSkills: curSkills } =
        latestMcpStateRef.current;

      const attachmentMeta = await Promise.all(
        files.map(async (f) => {
          const preview = await buildTabularPreview(f);
          return {
            name: f.name,
            label: getFileDescriptor(f).label,
            ...(preview ? { table: preview } : {}),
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


      // Última tentativa de imagem no Gemini: guarda o pedido para oferecer nova tentativa pelo OpenRouter.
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
        // Planilha anexada: mostra o resumo e espera a escolha. Só no envio novo, não em nova tentativa.
        if (!userMsgId) {
          const workbookFile = files.find(isWorkbookFile);
          if (workbookFile) {
            await offerWorkbookChoice(workbookFile, targetChatId);
            return;
          }
        }
        // A Decisions API só roda para tarefas. Conversa simples segue sem essa chamada extra.
        const decisionInsights = isDecisionsEnabled() && isTaskRequest(promptText, files)
          ? await callGeminiDecisionsAPI({
              prompt: promptText,
              files,
              signal: controller.signal,
            })
          : null;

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

        const result = await callGeminiTextAPI({
          prompt: promptText,
          history: baseHistory,
          files,
          modelChoice: options.model || getDefaultChatModel(),
          search: Boolean(options.search),
          research: Boolean(options.research),
          decisionInsights,
          mcpEnabledApps: curMcpApps,
          mcpConfig: curMcpCfg,
          agentsMd: curAgentsMd,
          enabledSkills: curSkills,
          requestToolApproval,
          onAgentStep: (step) => {
            if (step?.label) setAgentLiveStatus(step.label);
          },
          signal: controller.signal,
        });

        const docWorthy =
          Boolean(decisionInsights?.openInCanvas && decisionInsights?.intent !== "workspace") ||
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
          mcpCalls: result.mcpCalls || [],
          thoughts: result.thoughts || "",
          agentTrace: [
            ...(decisionInsights
              ? [
                  {
                    type: "decision",
                    title: `Decisions API (0 tokens saída): intenção "${decisionInsights.intent}" · complexidade ${decisionInsights.complexityScore}/3`,
                    detail: `web=${decisionInsights.needsLiveWeb ? "sim" : "não"} · canvas=${decisionInsights.openInCanvas ? "sim" : "não"} · tabela=${decisionInsights.wantsStructuredTable ? "sim" : "não"}`,
                  },
                ]
              : []),
            ...(result.agentTrace || []),
          ],
          isDocument: docWorthy,
          isResearchArtifact: Boolean(options.research),
          canvasTitle: docWorthy ? extractDocumentTitle(promptText, result.text) : "",
          timestamp: Date.now(),
        };

        updateChatById(targetChatId, (prev) => ({
          ...prev,
          messages: [...(prev.messages || []), assistantMsg],
        }));
        soundEngine.play("receive");
        addNotification("Resposta concluída", result.resolvedLabel || "", "success", null, "responses");
      } catch (err) {
        if (err?.name === "AbortError") {
          addNotification("Geração interrompida", "", "message", null, "responses");
        } else {
          const isImageError = err instanceof GeminiQuotaError || err instanceof GeminiBusyError;
          // Erro de imagem no Gemini: oferece nova tentativa (503) e a alternativa pelo OpenRouter (cota), sem trocar o provedor.
          const canRetryWithOpenRouter =
            isImageError && imageAttempt && getOpenRouterApiKey() && getFunctionPrefs("image").model;
          const openRouterAction = canRetryWithOpenRouter
            ? {
                label: "Tentar com OpenRouter",
                run: async () => {
                  addNotification("Gerando imagem com OpenRouter…", "Uma tentativa só, sem trocar o provedor ativo.");
                  try {
                    const imgResult = await generateImageWithOpenRouter(imageAttempt);
                    commitGeneratedImage(imgResult, imageAttempt.prompt, targetChatId);
                  } catch (retryErr) {
                    addNotification("Erro com OpenRouter", retryErr?.message || "Falha na comunicação com o OpenRouter", "error");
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
        abortControllerRef.current = null;
      }
    },
    [updateChatById, requestToolApproval, addNotification, offerWorkbookChoice]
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

  const handleEditMainCommand = useCallback(
    (messageId, newText) => {
      const currentChat = latestChatRef.current;
      const msgs = currentChat.messages || [];
      const idx = msgs.findIndex((m) => m.id === messageId);
      if (idx === -1) return;

      const updatedUserMsg = { ...msgs[idx], text: newText, editedAt: Date.now() };
      const keptHistory = [...msgs.slice(0, idx), updatedUserMsg];

      updateChatById(currentChat.id, { messages: keptHistory });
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

  const handleStopGenerating = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const executeCanvasTurn = useCallback(
    async ({ promptText, files = [], options = {}, baseCanvasMessages = [], targetChatId, userMsgId = null }) => {
      soundEngine.play("send");
      canvasAbortControllerRef.current?.abort();
      const controller = new AbortController();
      canvasAbortControllerRef.current = controller;

      setIsCanvasGenerating(true);

      const { mcpEnabledApps: curMcpApps, mcpConfig: curMcpCfg, agentsMd: curAgentsMd, enabledSkills: curSkills } =
        latestMcpStateRef.current;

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
        const currentCanvas = latestChatRef.current?.canvasData || {};
        const hasExistingDoc = Boolean((currentCanvas.content || "").trim());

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
                text: "Imagem atualizada no Canvas.",
                timestamp: Date.now(),
              },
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

Instrução: Aplique as alterações ou criações solicitadas pelo usuário e retorne o texto completo e atualizado do documento, mantendo formatação limpa em Markdown. Quando o usuário pedir gráfico ou tabela de dados, inclua um bloco de código com a linguagem "chart" contendo JSON válido no formato {"type":"bar"|"line"|"area"|"pie","title":"...","xKey":"coluna de categorias","series":["coluna numérica"],"data":[{...}]}; nunca use imagem para gráfico.`;

        const result = await callGeminiTextAPI({
          prompt: promptText,
          history: baseCanvasMessages,
          files,
          modelChoice: options.model || getDefaultChatModel(),
          search: Boolean(options.search),
          research: Boolean(options.research),
          isIncrementalEdit: hasExistingDoc,
          mcpEnabledApps: curMcpApps,
          mcpConfig: curMcpCfg,
          agentsMd: curAgentsMd,
          enabledSkills: curSkills,
          requestToolApproval,
          systemInstruction: canvasSystemPrompt,
          signal: controller.signal,
        });

        const nextTitle =
          currentCanvas.title || extractDocumentTitle(promptText, result.text);

        updateChatById(targetChatId, (prev) => ({
          ...prev,
          canvasData: {
            ...(prev.canvasData || {}),
            title: nextTitle,
            content: result.text,
            mode: "text",
            // Mantém as fontes anteriores só enquanto o texto ainda tiver citações [n].
            sources: result.sources?.length
              ? result.sources
              : /\[\d+\]/.test(result.text)
              ? prev.canvasData?.sources || []
              : [],
          },
          canvasMessages: [
            ...(prev.canvasMessages || []),
            {
              id: `cmsg-a-${Date.now()}`,
              role: "assistant",
              text: "Documento atualizado no Canvas.",
              timestamp: Date.now(),
            },
          ],
        }));
        soundEngine.play("receive");
        addNotification("Canvas atualizado", "Documento atualizado pelo chat do Canvas", "success", "canvas", "responses");
      } catch (err) {
        if (err?.name !== "AbortError") {
          addNotification("Erro no chat do Canvas", err?.message || "Falha ao atualizar", "error");
        }
      } finally {
        setIsCanvasGenerating(false);
        canvasAbortControllerRef.current = null;
      }
    },
    [staticAgentSystemPrompt, updateChatById, requestToolApproval, addNotification]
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
  // Dados Derivados de Renderização (Memoizados para Fluidez)
  // --------------------------------------------------------------------------
  const activeMcpServers = useMemo(
    () =>
      GOOGLE_MCP_SERVERS.filter((srv) =>
        srv.requiresGoogleLogin
          ? Boolean(mcpConfig.googleAccount?.email && mcpEnabledApps[srv.id])
          : Boolean(mcpEnabledApps[srv.id])
      ),
    [mcpEnabledApps, mcpConfig.googleAccount]
  );

  const activeMcpCount = activeMcpServers.length;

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
    (hasSpreadsheetTables && (canvasTab === "preview" || spreadsheetEditable));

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
                title="Exportar documento ou imagem"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
              >
                <Download className="size-3.5" />
                <span className="hidden sm:inline">Exportar</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                soundEngine.play("canvas");
                setSettingsPageOpen(false);
                setCanvasOpen((v) => !v);
              }}
              title={canvasOpen && !settingsPageOpen ? "Fechar Canvas" : "Abrir Canvas"}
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
              title="Histórico de conversas"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
            >
              <History className="size-3.5" />
              <span className="hidden sm:inline">Histórico</span>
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
              title="Configurações, Agentes, Skills e MCP"
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                settingsPageOpen
                  ? "bg-neutral-900 text-white"
                  : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              )}
            >
              <Settings className="size-3.5" />
              <span className="hidden sm:inline">Configurações</span>
              {activeMcpCount > 0 && !settingsPageOpen && (
                <span className="rounded-full bg-emerald-100 px-1.5 py-0.2 text-[10px] font-semibold text-emerald-800">
                  MCP {activeMcpCount}
                </span>
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotificationsOpen((v) => {
                    const next = !v;
                    if (next) {
                      setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
                    }
                    return next;
                  });
                }}
                aria-label="Central de notificações"
                title="Central de notificações"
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
                          <span className="text-xs font-semibold text-neutral-900">Notificações</span>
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
                                title="Marcar todas como lidas"
                                className="grid size-6 cursor-pointer place-items-center rounded-full text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-800"
                              >
                                <CheckCheck className="size-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={handleClearNotifications}
                                title="Limpar notificações"
                                className="grid size-6 cursor-pointer place-items-center rounded-full text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-red-600"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setNotificationPrefsOpen((v) => !v)}
                            title="Preferências de notificação"
                            aria-label="Preferências de notificação"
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
                          <button
                            type="button"
                            onClick={() =>
                              addNotification(
                                "Atividade registrada",
                                "Exemplo de notificação no espaço.branco",
                                "message"
                              )
                            }
                            className="cursor-pointer rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-medium text-neutral-700 transition-colors hover:bg-neutral-200"
                          >
                            Testar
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
                          <p className="text-xs font-semibold text-neutral-900">Quais avisos receber</p>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-neutral-500">
                            “Central” mostra na lista e na tela. “Navegador” usa o aviso do sistema, só quando a aba está em segundo plano.
                          </p>

                          <div className="mt-2.5 rounded-2xl bg-neutral-50 px-3 py-2 text-[11px] text-neutral-600">
                            {browserNotifPermission === "unsupported" ? (
                              <span>Este navegador não tem avisos do sistema.</span>
                            ) : browserNotifPermission === "granted" ? (
                              <span className="text-emerald-700">Avisos do navegador permitidos.</span>
                            ) : browserNotifPermission === "denied" ? (
                              <span>Bloqueados no navegador. Libere em Configurações do site.</span>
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
                            Sem origem neste app, por isso não aparecem aqui: {NOT_APPLICABLE_NOTIFICATIONS.join("; ")}.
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
                              : "Nenhuma notificação neste filtro"}
                          </p>
                          <p className="mt-0.5 text-[11px] text-neutral-400">
                            Eventos de exportação, MCP e agentes aparecerão aqui.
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
                                      {n.time}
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
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* PÁGINA DE CONFIGURAÇÕES */}
        {settingsPageOpen && (
          <SettingsView
            settingsSection={settingsSection}
            onChangeSection={setSettingsSection}
            agentsMd={agentsMd}
            onChangeAgentsMd={setAgentsMd}
            onResetAgentsMd={() => {
              setAgentsMd(DEFAULT_AGENTS_MD);
              addNotification("AGENTS.md restaurado para o padrão");
            }}
            enabledSkills={enabledSkills}
            onToggleSkill={(skill) =>
              setEnabledSkills((prev) => {
                const next = prev[skill.id] === false ? true : false;
                addNotification(
                  `Skill: ${skill.name}`,
                  next ? "Ativada sob demanda" : "Desativada",
                  next ? "success" : "message"
                );
                return { ...prev, [skill.id]: next };
              })
            }
            onExportAgentsBundle={handleExportAgentsBundle}
            mcpEnabledApps={mcpEnabledApps}
            onToggleMcpApp={(srv) =>
              setMcpEnabledApps((prev) => {
                const next = !prev[srv.id];
                addNotification(
                  srv.name,
                  next ? "Servidor MCP ativado" : "Desativado",
                  next ? "success" : "message"
                );
                return { ...prev, [srv.id]: next };
              })
            }
            mcpConfig={mcpConfig}
            onChangeMcpConfig={(patch) => setMcpConfig((prev) => ({ ...prev, ...patch }))}
            activeMcpCount={activeMcpCount}
            isConnectingGoogle={isConnectingGoogle}
            onStartGoogleLogin={handleStartGoogleAccountLogin}
            onDisconnectGoogle={handleDisconnectGoogleAccount}
            chatsCount={chats.length}
            onSaveContextNow={() => {
              try {
                localStorage.setItem(STORAGE_KEYS.chats, JSON.stringify(sanitizeChatsForStorage(chats)));
                addNotification(
                  "Contexto salvo",
                  "Todas as conversas e documentos foram gravados",
                  "success"
                );
              } catch {
                addNotification("Erro ao salvar contexto", "", "error");
              }
            }}
          />
        )}

        {/* CHAT PRINCIPAL / TELA INICIAL */}
        {!canvasOpen && !settingsPageOpen && (
          <main className="relative flex min-h-0 flex-1 flex-col">
            {!hasMessages ? (
              <div className="flex flex-1 flex-col items-center justify-center px-4 pb-10">
                <div className="mb-8 flex flex-col items-center text-center">
                  <div className="mb-6 flex size-11 items-center justify-center rounded-2xl border border-neutral-100 bg-neutral-50 shadow-sm">
                    <div className="size-2.5 rounded-full bg-neutral-900" />
                  </div>
                  <h1 className="mb-2.5 text-3xl font-light tracking-tight text-neutral-900 sm:text-5xl">
                    Simplicidade em branco.
                  </h1>
                  <p className="max-w-md text-sm font-light leading-relaxed text-neutral-500 sm:text-base">
                    Uma tela limpa, silenciosa e livre de distrações. Pronta para
                    receber suas ideias, textos ou projetos.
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
                        onDismissCanvasPrompt={handleDismissCanvasPrompt}
                        onChooseWorkbookMode={handleChooseWorkbookMode}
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
          <section className="relative flex min-h-0 flex-1 flex-col bg-white">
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
                      <span className="hidden sm:inline">Ações rápidas</span>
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
                    <span className="hidden sm:inline">Comparar</span>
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
                        {speakingId === "canvas-doc" ? "Parar" : "Ouvir"}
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
                    Fechar
                  </button>
                </div>
                <CanvasComparePanel
                  chatId={activeChatId}
                  canvasData={activeChat?.canvasData}
                  onUpdateCanvasData={handleUpdateCanvasData}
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
              />
            </div>

            {canvasChatOpen && (
              <div onClick={() => setCanvasChatOpen(false)} className="fixed inset-0 z-30" />
            )}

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
                !canvasWidgetPos && "inset-x-4 bottom-5 items-end sm:inset-x-auto sm:right-6 sm:bottom-6"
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
                    className="pointer-events-auto flex w-full max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-3xl border border-neutral-200/90 bg-white shadow-[0_20px_50px_-15px_rgb(0_0_0/0.22)] will-change-transform sm:w-[520px]"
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
                        aria-label="Minimizar chat do Canvas"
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
                            Peça ajustes de tom, expansões, traduções ou novas seções para este documento.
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
                                  Salvar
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
                                {cm.text}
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
                                  Editar
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      ))}
                      {isCanvasGenerating && (
                        <div className="flex items-center gap-1.5 text-[11px] text-neutral-400">
                          <Loader2 className="size-3 animate-spin text-neutral-600" />
                          <span>Atualizando documento…</span>
                        </div>
                      )}
                      <div ref={canvasChatEndRef} />
                    </div>

                    <div className="p-2">
                      <AIComposer
                        compact
                        placeholderOverride="Editar ou pedir ao Canvas…"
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
                    aria-label="Abrir chat do Canvas"
                    title="Clique para abrir o chat ou segure para arrastar"
                    className="pointer-events-auto grid size-14 cursor-grab touch-none place-items-center rounded-full bg-neutral-900 text-white shadow-[0_14px_34px_-8px_rgb(0_0_0/0.38)] transition-transform duration-150 select-none hover:scale-105 active:scale-95 active:cursor-grabbing sm:size-16"
                  >
                    <MessageSquare className="size-6 sm:size-7" />
                  </motion.button>
                )}
              </AnimatePresence>
            </div>
          </section>
        )}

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
                  <h2 className="text-sm font-semibold text-neutral-900">Histórico de Conversas</h2>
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
                      aria-label="Fechar histórico"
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
                      placeholder="Buscar conversas..."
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
                                  title="Editar título"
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
                                  title="Excluir"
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

        {/* MODAL HUMAN-IN-THE-LOOP: APROVAÇÃO DE AÇÃO EXTERNA DO AGENTE */}
        <AnimatePresence>
          {pendingToolApproval && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-50 bg-black/25"
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 10 }}
                transition={{ duration: 0.16 }}
                className="fixed top-1/2 left-1/2 z-50 w-[min(440px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-neutral-200 bg-white p-6 shadow-2xl"
              >
                <div className="flex items-center gap-2.5 text-amber-700">
                  <ShieldAlert className="size-5 shrink-0" />
                  <h3 className="text-base font-semibold text-neutral-900">
                    Confirmar ação do agente
                  </h3>
                </div>

                <p className="mt-2 text-xs leading-relaxed text-neutral-600">
                  O agente solicitou permissão para executar a ferramenta{" "}
                  <code className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-neutral-900">
                    {pendingToolApproval.toolName}()
                  </code>
                  :
                </p>

                <pre className="mt-3 max-h-40 overflow-auto rounded-2xl border border-neutral-200 bg-neutral-50 p-3 font-mono text-[11px] text-neutral-700">
                  {JSON.stringify(pendingToolApproval.args, null, 2)}
                </pre>

                <div className="mt-5 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => pendingToolApproval.resolve(false)}
                    className="cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
                  >
                    Recusar
                  </button>
                  <button
                    type="button"
                    onClick={() => pendingToolApproval.resolve(true)}
                    className="cursor-pointer rounded-full bg-neutral-900 px-4 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
                  >
                    Aprovar e executar
                  </button>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        {/* SISTEMA DE NOTIFICAÇÕES EMPILHADAS */}
        <ToastContainer />
      </div>
    </MotionConfig>
  );
}


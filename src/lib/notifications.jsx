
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
  Bell,
  CheckCircle2,
  AlertTriangle,
  Info,
  CheckCheck,
} from "lucide-react";

import { cn } from "./utils";
import { t } from "../i18n/index.js";

// 3. SISTEMA DE NOTIFICAÇÕES EMPILHADAS & ÁUDIO SINTETIZADO
// ============================================================================

/** Subtle sound feedback engine via the Web Audio API, with no external dependencies */
export const soundEngine = {
  enabled: true,
  ctx: null,
  play(type = "tap") {
    if (!this.enabled || typeof window === "undefined") return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) this.ctx = new AudioCtx();
      if (this.ctx.state === "suspended") this.ctx.resume();

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.connect(gain);
      gain.connect(this.ctx.destination);

      if (type === "send") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.exponentialRampToValueAtTime(640, now + 0.08);
        gain.gain.setValueAtTime(0.035, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
        osc.start(now);
        osc.stop(now + 0.095);
      } else if (type === "receive") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(528, now);
        osc.frequency.exponentialRampToValueAtTime(792, now + 0.14);
        gain.gain.setValueAtTime(0.03, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
        osc.start(now);
        osc.stop(now + 0.17);
      } else if (type === "canvas") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(340, now);
        osc.frequency.exponentialRampToValueAtTime(510, now + 0.11);
        gain.gain.setValueAtTime(0.03, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
        osc.start(now);
        osc.stop(now + 0.13);
      } else {
        osc.type = "sine";
        osc.frequency.setValueAtTime(580, now);
        gain.gain.setValueAtTime(0.022, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
        osc.start(now);
        osc.stop(now + 0.07);
      }
    } catch {
      // ignora restrições de autoplay do navegador
    }
  },
};

/** Minimal store for stackable toast notifications */
export const toastStore = {
  items: [],
  listeners: new Set(),
  emit() {
    this.listeners.forEach((fn) => fn([...this.items]));
  },
  add(toast) {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    this.items = [{ id, ...toast }, ...this.items].slice(0, 4);
    this.emit();
    window.setTimeout(() => this.remove(id), 3800);
    return id;
  },
  remove(id) {
    this.items = this.items.filter((item) => item.id !== id);
    this.emit();
  },
};

export function useToasts() {
  return useMemo(
    () => ({
      message: (opts) =>
        toastStore.add(
          typeof opts === "string"
            ? { text: opts, tone: "neutral", duration: 4000 }
            : { duration: 4000, ...opts, tone: opts.tone || "neutral" }
        ),
      success: (text, opts = {}) =>
        toastStore.add({ text, tone: "success", duration: 3800, ...opts }),
      warning: (text, opts = {}) =>
        toastStore.add({ text, tone: "warning", duration: 4600, ...opts }),
      error: (text, opts = {}) =>
        toastStore.add({ text, tone: "error", duration: 5200, ...opts }),
    }),
    []
  );
}

export const ToastToneIcon = memo(function ToastToneIcon({ tone }) {
  if (tone === "success") {
    return <CheckCircle2 className="size-4 shrink-0 text-emerald-600" strokeWidth={2.2} />;
  }
  if (tone === "warning") {
    return <AlertTriangle className="size-4 shrink-0 text-amber-600" strokeWidth={2.2} />;
  }
  if (tone === "error") {
    return <AlertTriangle className="size-4 shrink-0 text-red-600" strokeWidth={2.2} />;
  }
  return <Info className="size-4 shrink-0 text-neutral-700" strokeWidth={2.2} />;
});

export const ToastContainer = memo(function ToastContainer() {
  const [items, setItems] = useState([]);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    toastStore.listeners.add(setItems);
    return () => toastStore.listeners.delete(setItems);
  }, []);

  useEffect(() => {
    if (items.length === 0) setHovered(false);
  }, [items.length]);

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="pointer-events-none fixed bottom-4 left-4 z-50 flex flex-col-reverse items-start sm:bottom-6 sm:left-6"
      style={{ gap: hovered ? 10 : -34 }}
    >
      <AnimatePresence initial={false} mode="popLayout">
        {items.map((toast, index) => {
          const isFront = index === 0;
          const depthScale = hovered ? 1 : Math.max(0.92, 1 - index * 0.035);
          const depthOpacity = hovered ? 1 : Math.max(0.55, 1 - index * 0.16);

          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: 18, scale: 0.95 }}
              animate={{
                opacity: depthOpacity,
                y: 0,
                scale: depthScale,
              }}
              exit={{ opacity: 0, x: -24, scale: 0.94 }}
              transition={{ type: "spring", stiffness: 460, damping: 32 }}
              style={{ zIndex: 50 - index }}
              className={cn(
                "pointer-events-auto relative flex w-[min(360px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border backdrop-blur-md transition-shadow",
                toast.tone === "success"
                  ? "border-emerald-200/90 bg-white/95 text-emerald-950 shadow-[0_14px_30px_-10px_rgb(16_185_129/0.18)]"
                  : toast.tone === "warning"
                  ? "border-amber-200/90 bg-white/95 text-amber-950 shadow-[0_14px_30px_-10px_rgb(245_158_11/0.18)]"
                  : toast.tone === "error"
                  ? "border-red-200/90 bg-white/95 text-red-950 shadow-[0_14px_30px_-10px_rgb(239_68_68/0.2)]"
                  : "border-neutral-200/90 bg-white/95 text-neutral-900 shadow-[0_14px_30px_-10px_rgb(0_0_0/0.14)]",
                isFront && "ring-1 ring-black/[0.03]"
              )}
            >
              <div className="flex items-start gap-2.5 px-3.5 py-3 text-xs">
                <span className="mt-0.5">
                  <ToastToneIcon tone={toast.tone} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="leading-snug font-medium">{toast.text}</p>
                  {items.length > 1 && isFront && !hovered && (
                    <p className="mt-1 text-[10.5px] text-neutral-400">
                      +{items.length - 1} na pilha · passe o mouse para expandir
                    </p>
                  )}
                </div>

                {toast.onUndoAction && (
                  <button
                    type="button"
                    onClick={() => {
                      toast.onUndoAction();
                      toastStore.remove(toast.id);
                    }}
                    className="shrink-0 cursor-pointer rounded-full bg-neutral-900 px-2.5 py-1 text-[11px] font-medium text-white transition-opacity hover:opacity-90"
                  >
                    Desfazer
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => toastStore.remove(toast.id)}
                  aria-label={t("notif.close")}
                  className="grid size-5 shrink-0 cursor-pointer place-items-center rounded-full text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-800"
                >
                  <X className="size-3.5" />
                </button>
              </div>

              {toast.duration > 0 && (
                <motion.div
                  initial={{ scaleX: 1 }}
                  animate={{ scaleX: 0 }}
                  transition={{ duration: toast.duration / 1000, ease: "linear" }}
                  style={{ transformOrigin: "left" }}
                  className={cn(
                    "h-[2px] w-full opacity-55",
                    toast.tone === "success"
                      ? "bg-emerald-500"
                      : toast.tone === "warning"
                      ? "bg-amber-500"
                      : toast.tone === "error"
                      ? "bg-red-500"
                      : "bg-neutral-800"
                  )}
                />
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
});


import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Brush,
  Check,
  Crop,
  Download,
  Edit3,
  Eraser,
  Eye,
  MessageSquare,
  Mic,
  MousePointer2,
  Palette,
  Redo2,
  RotateCcw,
  Sparkles,
  Undo2,
  Upload,
  X,
} from "lucide-react";
import { t } from "../i18n";
import { cn } from "../lib/utils";
import {
  ASPECT_RATIOS,
  STYLE_PRESETS,
  aspectScaleFor,
  clampScale,
  pushHistoryEntry,
  resolvePromptFilter,
  toImageCoords,
} from "../lib/imageEditor";

const TOOLS = [
  { id: "style", labelKey: "imageEditor.tool.style", icon: Palette },
  { id: "describe", labelKey: "imageEditor.tool.describe", icon: MessageSquare },
  { id: "select", labelKey: "imageEditor.tool.select", icon: MousePointer2 },
  { id: "resize", labelKey: "imageEditor.tool.resize", icon: Crop },
  { id: "erase", labelKey: "imageEditor.tool.erase", icon: Eraser },
];

const BUTTON_BASE =
  "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40";
const BUTTON_GHOST = `${BUTTON_BASE} text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900`;
const BUTTON_OUTLINE = `${BUTTON_BASE} border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100`;
const BUTTON_PRIMARY = `${BUTTON_BASE} bg-neutral-900 text-white hover:bg-neutral-800`;
const BUTTON_DANGER = `${BUTTON_BASE} bg-red-600 text-white hover:bg-red-700`;
const INPUT_CLASS =
  "min-w-0 flex-1 rounded-full border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-sm text-neutral-900 outline-none focus:border-neutral-400";

function isTypingTarget(target) {
  return target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function drawLayer(width, height, draw) {
  const layer = document.createElement("canvas");
  layer.width = width;
  layer.height = height;
  draw(layer.getContext("2d"));
  return layer;
}

/**
 * Minimal image editor shown in the Canvas when it is in image mode.
 * Edits are local canvas operations for now; the Nano Banana 3 call comes in a later change.
 * `onChange(dataUrl)` persists each version to the chat, `onNotify(title, detail, tone)` shows feedback.
 */
export default function CanvasImageEditor({ imageUrl, title, onChange, onNotify }) {
  const [timeline, setTimeline] = useState(() => ({ history: [imageUrl], index: 0 }));
  const currentImage = timeline.history[timeline.index];
  const canUndo = timeline.index > 0;
  const canRedo = timeline.index < timeline.history.length - 1;

  const [imageSize, setImageSize] = useState({ width: 960, height: 640 });
  const [activeTool, setActiveTool] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isComparing, setIsComparing] = useState(false);

  const [styleId, setStyleId] = useState(STYLE_PRESETS[0].id);
  const [styleIntensity, setStyleIntensity] = useState(75);
  const [styleRefImg, setStyleRefImg] = useState(null);

  const [promptText, setPromptText] = useState("");
  const [lastPrompt, setLastPrompt] = useState("");
  const [isEditingLastPrompt, setIsEditingLastPrompt] = useState(false);
  const [isListening, setIsListening] = useState(false);

  const [selectMode, setSelectMode] = useState("brush");
  const [selectBrushSize, setSelectBrushSize] = useState(40);
  const [hasSelectionMask, setHasSelectionMask] = useState(false);
  const [selectQuickPrompt, setSelectQuickPrompt] = useState("");

  const [eraseBrushSize, setEraseBrushSize] = useState(36);
  const [hasEraseMask, setHasEraseMask] = useState(false);
  const [cursorPos, setCursorPos] = useState({ x: -100, y: -100, visible: false });

  const [aspectId, setAspectId] = useState("original");
  const [resizeScale, setResizeScale] = useState({ w: 1, h: 1 });
  const [resizePrompt, setResizePrompt] = useState("");

  const canvasRef = useRef(null);
  const maskCanvasRef = useRef(null);
  const panelRef = useRef(null);
  const dockRef = useRef(null);
  const fileInputRef = useRef(null);
  const styleRefInputRef = useRef(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef(null);

  const toast = useCallback((title, tone = "success") => onNotify?.(title, "", tone), [onNotify]);

  // Persist a version of the image to the chat, so it survives reloads and feeds the next edit.
  const commit = useCallback(
    (dataUrl) => {
      setTimeline((prev) => pushHistoryEntry(prev.history, prev.index, dataUrl));
      onChange?.(dataUrl);
    },
    [onChange]
  );

  const clearMasks = useCallback(() => {
    const mask = maskCanvasRef.current;
    if (mask) mask.getContext("2d").clearRect(0, 0, mask.width, mask.height);
    setHasSelectionMask(false);
    setHasEraseMask(false);
  }, []);

  const goTo = useCallback(
    (nextIndex) => {
      if (nextIndex < 0 || nextIndex >= timeline.history.length) return;
      setTimeline((prev) => ({ ...prev, index: nextIndex }));
      onChange?.(timeline.history[nextIndex]);
      clearMasks();
    },
    [timeline.history, onChange, clearMasks]
  );

  // Draw the current version and keep the mask layer in sync with its size.
  useEffect(() => {
    let cancelled = false;
    loadImage(currentImage).then((img) => {
      if (cancelled || !canvasRef.current) return;
      const canvas = canvasRef.current;
      canvas.width = img.width;
      canvas.height = img.height;
      if (maskCanvasRef.current) {
        maskCanvasRef.current.width = img.width;
        maskCanvasRef.current.height = img.height;
      }
      setImageSize({ width: img.width, height: img.height });
      const ctx = canvas.getContext("2d");
      const preset = STYLE_PRESETS.find((p) => p.id === styleId);
      ctx.filter =
        activeTool === "style" && !isComparing && preset ? preset.filter(styleIntensity / 100) : "none";
      ctx.drawImage(img, 0, 0);
      ctx.filter = "none";
    });
    return () => {
      cancelled = true;
    };
  }, [currentImage, activeTool, styleId, styleIntensity, isComparing]);

  // Close the floating panel when the user clicks outside of it.
  useEffect(() => {
    if (!activeTool) return undefined;
    const onDown = (e) => {
      const inside =
        panelRef.current?.contains(e.target) ||
        dockRef.current?.contains(e.target) ||
        maskCanvasRef.current?.contains(e.target);
      if (!inside) setActiveTool(null);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [activeTool]);

  // Shortcuts: [ and ] change brush size, Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z undo and redo.
  useEffect(() => {
    const onKey = (e) => {
      if (isTypingTarget(e.target)) return;
      if (e.key === "[" || e.key === "]") {
        const delta = e.key === "]" ? 6 : -6;
        if (activeTool === "erase") setEraseBrushSize((s) => Math.min(120, Math.max(8, s + delta)));
        if (activeTool === "select") setSelectBrushSize((s) => Math.min(120, Math.max(8, s + delta)));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        goTo(e.shiftKey ? timeline.index + 1 : timeline.index - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeTool, goTo, timeline.index]);

  const toggleTool = (id) => {
    setActiveTool((prev) => (prev === id ? null : id));
    setIsComparing(false);
    if (id !== "select" && id !== "erase") clearMasks();
  };

  const readFile = (file, onLoad) => {
    const reader = new FileReader();
    reader.onload = (ev) => onLoad(ev.target.result);
    reader.readAsDataURL(file);
  };

  const handleOpenImage = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    readFile(file, (dataUrl) => {
      commit(dataUrl);
      clearMasks();
      setResizeScale({ w: 1, h: 1 });
      setAspectId("original");
      toast(t("imageEditor.toast.loaded"));
    });
  };

  const handleDownload = () => {
    const link = document.createElement("a");
    link.href = currentImage;
    link.download = `${(title || "imagem-canvas").toLowerCase().replace(/\s+/g, "-")}.png`;
    link.click();
    toast(t("imageEditor.toast.exported"));
  };

  // Runs a canvas operation after a short delay, so the processing state shows up.
  const runEdit = (delay, operation, doneKey) => {
    setIsProcessing(true);
    setTimeout(async () => {
      try {
        const img = await loadImage(currentImage);
        const dataUrl = await operation(img);
        if (dataUrl) {
          commit(dataUrl);
          clearMasks();
          if (doneKey) toast(t(doneKey));
        }
      } catch {
        toast(t("imageEditor.toast.failed"), "error");
      } finally {
        setIsProcessing(false);
      }
    }, delay);
  };

  const handleApplyStyle = () => {
    const preset = STYLE_PRESETS.find((p) => p.id === styleId);
    runEdit(
      320,
      (img) => {
        const out = document.createElement("canvas");
        out.width = img.width;
        out.height = img.height;
        const ctx = out.getContext("2d");
        ctx.filter = preset ? preset.filter(styleIntensity / 100) : "none";
        ctx.drawImage(img, 0, 0);
        return out.toDataURL("image/png");
      },
      "imageEditor.toast.style"
    );
  };

  const handleApplyPrompt = (text) => {
    const clean = (text ?? promptText).trim();
    if (!clean) return;
    setLastPrompt(clean);
    setIsEditingLastPrompt(false);
    setPromptText("");
    runEdit(
      420,
      (img) => {
        const out = document.createElement("canvas");
        out.width = img.width;
        out.height = img.height;
        const ctx = out.getContext("2d");
        ctx.filter = resolvePromptFilter(clean);
        ctx.drawImage(img, 0, 0);
        return out.toDataURL("image/png");
      },
      "imageEditor.toast.described"
    );
  };

  const handleVoiceInput = () => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      toast(t("imageEditor.voiceUnsupported"), "error");
      return;
    }
    const recognition = new Recognition();
    recognition.lang = "pt-BR";
    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setPromptText((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    recognition.start();
  };

  const applyToSelection = () => {
    if (!hasSelectionMask || !selectQuickPrompt.trim()) return;
    const text = selectQuickPrompt;
    setSelectQuickPrompt("");
    runEdit(
      380,
      (img) => {
        const out = document.createElement("canvas");
        out.width = img.width;
        out.height = img.height;
        out.getContext("2d").drawImage(img, 0, 0);
        const layer = drawLayer(img.width, img.height, (ctx) => {
          ctx.filter = resolvePromptFilter(text);
          ctx.drawImage(img, 0, 0);
          ctx.filter = "none";
          ctx.globalCompositeOperation = "destination-in";
          ctx.drawImage(maskCanvasRef.current, 0, 0);
        });
        out.getContext("2d").drawImage(layer, 0, 0);
        return out.toDataURL("image/png");
      },
      "imageEditor.toast.selection"
    );
  };

  const applyErase = () => {
    if (!hasEraseMask && !hasSelectionMask) return;
    runEdit(
      360,
      (img) => {
        const out = document.createElement("canvas");
        out.width = img.width;
        out.height = img.height;
        const ctx = out.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const fill = drawLayer(img.width, img.height, (fCtx) => {
          fCtx.filter = "blur(18px) brightness(1.03)";
          fCtx.drawImage(img, 0, 0);
          fCtx.filter = "none";
          fCtx.globalCompositeOperation = "destination-in";
          fCtx.drawImage(maskCanvasRef.current, 0, 0);
        });
        ctx.drawImage(fill, 0, 0);
        return out.toDataURL("image/png");
      },
      "imageEditor.toast.erased"
    );
  };

  const drawStroke = (x1, y1, x2, y2) => {
    const mask = maskCanvasRef.current;
    if (!mask) return;
    const ctx = mask.getContext("2d");
    const size = activeTool === "erase" ? eraseBrushSize : selectBrushSize;
    const displayWidth = mask.getBoundingClientRect().width || mask.width;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = size * (mask.width / displayWidth);
    ctx.strokeStyle = activeTool === "erase" ? "rgba(239, 68, 68, 0.45)" : "rgba(23, 23, 23, 0.38)";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
    if (activeTool === "erase") setHasEraseMask(true);
    if (activeTool === "select") setHasSelectionMask(true);
  };

  const pointerPosition = (e) => {
    const mask = maskCanvasRef.current;
    const point = e.touches ? e.touches[0] : e;
    return toImageCoords(point.clientX, point.clientY, mask?.getBoundingClientRect(), mask?.width, mask?.height);
  };

  const startDrawing = (e) => {
    if (activeTool !== "select" && activeTool !== "erase") return;
    const { x, y } = pointerPosition(e);

    if (activeTool === "select" && selectMode === "smart") {
      // Placeholder for object detection: marks an oval around the click.
      const mask = maskCanvasRef.current;
      const ctx = mask.getContext("2d");
      ctx.save();
      ctx.fillStyle = "rgba(23, 23, 23, 0.35)";
      ctx.strokeStyle = "rgba(23, 23, 23, 0.9)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y, mask.width * 0.14, mask.height * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      setHasSelectionMask(true);
      return;
    }

    isDrawingRef.current = true;
    lastPointRef.current = { x, y };
    drawStroke(x, y, x, y);
  };

  const moveDrawing = (e) => {
    if (activeTool === "erase" || (activeTool === "select" && selectMode === "brush")) {
      const point = e.touches ? e.touches[0] : e;
      setCursorPos({ x: point.clientX, y: point.clientY, visible: true });
    }
    if (!isDrawingRef.current || !lastPointRef.current) return;
    const { x, y } = pointerPosition(e);
    drawStroke(lastPointRef.current.x, lastPointRef.current.y, x, y);
    lastPointRef.current = { x, y };
  };

  const stopDrawing = () => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };

  const invertSelection = () => {
    const mask = maskCanvasRef.current;
    if (!mask) return;
    const ctx = mask.getContext("2d");
    const copy = drawLayer(mask.width, mask.height, (c) => c.drawImage(mask, 0, 0));
    ctx.clearRect(0, 0, mask.width, mask.height);
    ctx.fillStyle = "rgba(23, 23, 23, 0.38)";
    ctx.fillRect(0, 0, mask.width, mask.height);
    ctx.globalCompositeOperation = "destination-out";
    ctx.drawImage(copy, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    setHasSelectionMask(true);
  };

  const selectAspect = (aspect) => {
    setAspectId(aspect.id);
    setResizeScale(aspect.ratio ? aspectScaleFor(imageSize.width, imageSize.height, aspect.ratio) : { w: 1, h: 1 });
  };

  // Window listeners for a resize drag; removed on mouseup and on unmount.
  const dragCleanupRef = useRef(null);
  useEffect(() => () => dragCleanupRef.current?.(), []);

  const startResizeDrag = (handle, e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCleanupRef.current?.();
    const start = resizeScale;
    const startX = e.clientX;
    const startY = e.clientY;
    const move = (ev) => {
      const dx = (ev.clientX - startX) / 280;
      const dy = (ev.clientY - startY) / 280;
      const next = { ...start };
      if (handle.includes("e")) next.w = clampScale(start.w + dx);
      if (handle.includes("w")) next.w = clampScale(start.w - dx);
      if (handle.includes("s")) next.h = clampScale(start.h + dy);
      if (handle.includes("n")) next.h = clampScale(start.h - dy);
      setResizeScale(next);
      setAspectId("custom");
    };
    const cleanup = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", cleanup);
      dragCleanupRef.current = null;
    };
    dragCleanupRef.current = cleanup;
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", cleanup);
  };

  const applyResize = () => {
    runEdit(
      450,
      (img) => {
        const newW = Math.round(img.width * resizeScale.w);
        const newH = Math.round(img.height * resizeScale.h);
        const out = document.createElement("canvas");
        out.width = newW;
        out.height = newH;
        const ctx = out.getContext("2d");
        // Placeholder fill for the new area; the model-based outpainting comes later.
        ctx.filter = "blur(26px) brightness(1.04)";
        ctx.drawImage(img, -newW * 0.05, -newH * 0.05, newW * 1.1, newH * 1.1);
        ctx.filter = "none";
        ctx.drawImage(img, Math.round((newW - img.width) / 2), Math.round((newH - img.height) / 2));
        return out.toDataURL("image/png");
      },
      "imageEditor.toast.resized"
    );
    setResizeScale({ w: 1, h: 1 });
    setAspectId("original");
    setResizePrompt("");
  };

  const handleStyleRef = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) readFile(file, setStyleRefImg);
  };

  const activeBrushPx = activeTool === "erase" ? eraseBrushSize : selectBrushSize;
  const isBrushCursor = activeTool === "erase" || (activeTool === "select" && selectMode === "brush");
  const isSmartSelect = activeTool === "select" && selectMode === "smart";

  return (
    <div className="relative flex h-full min-h-[60dvh] w-full flex-col overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50">
      <div className="flex items-center justify-between gap-2 border-b border-neutral-200 bg-white px-3 py-2">
        <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-medium text-neutral-700">
          {t("imageEditor.model")}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={BUTTON_GHOST}
            onClick={() => goTo(timeline.index - 1)}
            disabled={!canUndo}
            title={t("imageEditor.undo")}
          >
            <Undo2 className="size-3.5" />
          </button>
          <button
            type="button"
            className={BUTTON_GHOST}
            onClick={() => goTo(timeline.index + 1)}
            disabled={!canRedo}
            title={t("imageEditor.redo")}
          >
            <Redo2 className="size-3.5" />
          </button>
          <button type="button" className={BUTTON_OUTLINE} onClick={() => fileInputRef.current?.click()}>
            <Upload className="size-3.5" />
            <span className="hidden sm:inline">{t("imageEditor.open")}</span>
          </button>
          <button type="button" className={BUTTON_PRIMARY} onClick={handleDownload}>
            <Download className="size-3.5" />
            <span className="hidden sm:inline">{t("imageEditor.export")}</span>
          </button>
          <input ref={fileInputRef} type="file" accept="image/*" onChange={handleOpenImage} className="hidden" />
        </div>
      </div>

      <main className="flex flex-1 items-center justify-center overflow-hidden p-6 pb-32">
        <div
          className={cn(
            "relative flex items-center justify-center transition-all duration-150",
            activeTool === "resize" && "rounded-lg border border-dashed border-neutral-400 bg-[length:16px_16px] bg-[linear-gradient(45deg,#e5e5e5_25%,transparent_25%),linear-gradient(-45deg,#e5e5e5_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e5e5e5_75%),linear-gradient(-45deg,transparent_75%,#e5e5e5_75%)] bg-white"
          )}
          style={
            activeTool === "resize"
              ? {
                  width: `min(78vw, ${Math.round(620 * resizeScale.w)}px)`,
                  height: `min(62vh, ${Math.round(415 * resizeScale.h)}px)`,
                }
              : undefined
          }
        >
          <canvas
            ref={canvasRef}
            className="block max-h-[62dvh] max-w-[78vw] rounded-lg bg-white object-contain shadow-sm"
            aria-label={title || t("imageEditor.imageAlt")}
          />
          <canvas
            ref={maskCanvasRef}
            onMouseDown={startDrawing}
            onMouseMove={moveDrawing}
            onMouseUp={stopDrawing}
            onMouseLeave={() => {
              stopDrawing();
              setCursorPos((c) => ({ ...c, visible: false }));
            }}
            onTouchStart={startDrawing}
            onTouchMove={moveDrawing}
            onTouchEnd={stopDrawing}
            className={cn(
              "absolute inset-0 m-auto h-auto max-h-full w-auto max-w-full rounded-lg",
              isBrushCursor || isSmartSelect ? "pointer-events-auto" : "pointer-events-none",
              isBrushCursor && "cursor-none",
              isSmartSelect && "cursor-crosshair"
            )}
          />

          {isProcessing && (
            <div className="absolute inset-0 z-20 flex items-center justify-center rounded-lg bg-white/55 backdrop-blur-[2px]">
              <div className="flex items-center gap-2 rounded-full bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white">
                <Sparkles className="size-3.5 animate-pulse" />
                {t("imageEditor.processing")}
              </div>
            </div>
          )}

          {activeTool === "resize" &&
            ["nw", "n", "ne", "e", "se", "s", "sw", "w"].map((dir) => (
              <div
                key={dir}
                onMouseDown={(e) => startResizeDrag(dir, e)}
                className={cn("absolute z-20 size-3 border border-neutral-900 bg-white", HANDLE_POS[dir])}
              />
            ))}
        </div>
      </main>

      {isBrushCursor && cursorPos.visible && (
        <div
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded-full border border-neutral-900 bg-white/20"
          style={{ left: cursorPos.x, top: cursorPos.y, width: activeBrushPx, height: activeBrushPx }}
        />
      )}

      {activeTool && (
        <div
          ref={panelRef}
          className="absolute bottom-16 left-1/2 z-40 w-[92%] max-w-2xl -translate-x-1/2 rounded-xl border border-neutral-200 bg-white/95 p-3 shadow-sm backdrop-blur"
        >
          {activeTool === "style" && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {STYLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setStyleId(preset.id)}
                    className={cn(
                      "flex shrink-0 flex-col items-center gap-1 text-[11px] font-medium text-neutral-700",
                      styleId !== preset.id && "opacity-70 hover:opacity-100"
                    )}
                  >
                    <span
                      className={cn(
                        "size-14 overflow-hidden rounded-lg border",
                        styleId === preset.id ? "border-neutral-900 ring-1 ring-neutral-900" : "border-neutral-200"
                      )}
                    >
                      <img
                        src={currentImage}
                        alt=""
                        className="size-full object-cover"
                        style={{ filter: preset.thumbFilter }}
                      />
                    </span>
                    {t(preset.labelKey)}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => styleRefInputRef.current?.click()}
                  className="flex shrink-0 flex-col items-center gap-1 text-[11px] text-neutral-600"
                >
                  <span className="flex size-14 items-center justify-center overflow-hidden rounded-lg border border-dashed border-neutral-300 bg-neutral-50">
                    {styleRefImg ? (
                      <img src={styleRefImg} alt="" className="size-full object-cover" />
                    ) : (
                      <Upload className="size-4 text-neutral-500" />
                    )}
                  </span>
                  {t("imageEditor.styleReference")}
                </button>
                <input ref={styleRefInputRef} type="file" accept="image/*" onChange={handleStyleRef} className="hidden" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-3">
                <label className="flex min-w-40 flex-1 items-center gap-2.5 text-xs text-neutral-500">
                  {t("imageEditor.intensity", { n: styleIntensity })}
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={styleIntensity}
                    onChange={(e) => setStyleIntensity(Number(e.target.value))}
                    className="flex-1 accent-neutral-900"
                  />
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    className={BUTTON_OUTLINE}
                    onMouseDown={() => setIsComparing(true)}
                    onMouseUp={() => setIsComparing(false)}
                    onMouseLeave={() => setIsComparing(false)}
                    onTouchStart={() => setIsComparing(true)}
                    onTouchEnd={() => setIsComparing(false)}
                  >
                    <Eye className="size-3.5" />
                    {t("imageEditor.compare")}
                  </button>
                  <button type="button" className={BUTTON_PRIMARY} onClick={handleApplyStyle}>
                    <Check className="size-3.5" />
                    {t("imageEditor.apply")}
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTool === "describe" && (
            <div className="flex flex-col gap-2">
              {lastPrompt && !isEditingLastPrompt && (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-neutral-50 px-2.5 py-1.5 text-xs text-neutral-600">
                  <span className="truncate">{t("imageEditor.lastPrompt", { text: lastPrompt })}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPromptText(lastPrompt);
                      setIsEditingLastPrompt(true);
                    }}
                    className="inline-flex shrink-0 items-center gap-1 text-neutral-800 hover:underline"
                  >
                    <Edit3 className="size-3" />
                    {t("imageEditor.edit")}
                  </button>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleApplyPrompt()}
                  placeholder={t("imageEditor.describePlaceholder")}
                  className={INPUT_CLASS}
                  autoFocus
                />
                <button
                  type="button"
                  onClick={handleVoiceInput}
                  title={t("imageEditor.dictate")}
                  className={cn(
                    "rounded-full border p-2 transition-colors",
                    isListening
                      ? "border-red-500 bg-red-50 text-red-600"
                      : "border-neutral-200 text-neutral-600 hover:bg-neutral-100"
                  )}
                >
                  <Mic className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyPrompt()}
                  disabled={!promptText.trim()}
                  className={cn(BUTTON_PRIMARY, "rounded-full p-2")}
                  title={t("imageEditor.apply")}
                >
                  <ArrowUp className="size-4" />
                </button>
              </div>
            </div>
          )}

          {activeTool === "select" && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectMode("smart")}
                  className={selectMode === "smart" ? BUTTON_PRIMARY : BUTTON_OUTLINE}
                >
                  <MousePointer2 className="size-3.5" />
                  {t("imageEditor.smartSelect")}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectMode("brush")}
                  className={selectMode === "brush" ? BUTTON_PRIMARY : BUTTON_OUTLINE}
                >
                  <Brush className="size-3.5" />
                  {t("imageEditor.brush")}
                </button>
              </div>
              {selectMode === "brush" && (
                <label className="flex min-w-32 max-w-52 flex-1 items-center gap-2 text-xs text-neutral-500">
                  {t("imageEditor.brushSize", { n: selectBrushSize })}
                  <input
                    type="range"
                    min={8}
                    max={120}
                    value={selectBrushSize}
                    onChange={(e) => setSelectBrushSize(Number(e.target.value))}
                    className="flex-1 accent-neutral-900"
                  />
                </label>
              )}
              {hasSelectionMask && (
                <div className="flex w-full flex-col gap-2 md:w-auto">
                  <div className="flex items-center gap-1.5">
                    <button type="button" className={BUTTON_OUTLINE} onClick={invertSelection}>
                      {t("imageEditor.invert")}
                    </button>
                    <button type="button" className={BUTTON_OUTLINE} onClick={clearMasks}>
                      {t("imageEditor.clear")}
                    </button>
                    <button type="button" className={BUTTON_DANGER} onClick={applyErase}>
                      {t("imageEditor.erase")}
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={selectQuickPrompt}
                      onChange={(e) => setSelectQuickPrompt(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && applyToSelection()}
                      placeholder={t("imageEditor.selectionPlaceholder")}
                      className={INPUT_CLASS}
                    />
                    <button type="button" className={cn(BUTTON_PRIMARY, "p-2")} onClick={applyToSelection}>
                      <ArrowUp className="size-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTool === "resize" && (
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {ASPECT_RATIOS.map((ar) => (
                    <button
                      key={ar.id}
                      type="button"
                      onClick={() => selectAspect(ar)}
                      className={aspectId === ar.id ? BUTTON_PRIMARY : BUTTON_OUTLINE}
                    >
                      {ar.label}
                    </button>
                  ))}
                </div>
                <button type="button" className={BUTTON_PRIMARY} onClick={applyResize}>
                  <Check className="size-3.5" />
                  {t("imageEditor.expand")}
                </button>
              </div>
              <input
                type="text"
                value={resizePrompt}
                onChange={(e) => setResizePrompt(e.target.value)}
                placeholder={t("imageEditor.expandPlaceholder")}
                className={INPUT_CLASS}
              />
            </div>
          )}

          {activeTool === "erase" && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex min-w-40 flex-1 items-center gap-2 text-xs text-neutral-500">
                {t("imageEditor.eraseThickness", { n: eraseBrushSize })}
                <input
                  type="range"
                  min={8}
                  max={120}
                  value={eraseBrushSize}
                  onChange={(e) => setEraseBrushSize(Number(e.target.value))}
                  className="flex-1 accent-neutral-900"
                />
              </label>
              <div className="flex items-center gap-1.5">
                {hasEraseMask && (
                  <button type="button" className={BUTTON_OUTLINE} onClick={clearMasks}>
                    <RotateCcw className="size-3.5" />
                    {t("imageEditor.clear")}
                  </button>
                )}
                <button type="button" className={BUTTON_PRIMARY} disabled={!hasEraseMask} onClick={applyErase}>
                  <Check className="size-3.5" />
                  {t("imageEditor.apply")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <nav
        ref={dockRef}
        className="absolute bottom-3 left-1/2 z-40 flex max-w-[96%] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-full border border-neutral-200 bg-white/95 p-1 shadow-sm backdrop-blur"
      >
        {TOOLS.map((tool) => {
          const Icon = tool.icon;
          const isActive = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => toggleTool(tool.id)}
              className={cn(
                "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                isActive ? "bg-neutral-900 text-white" : "text-neutral-700 hover:bg-neutral-100"
              )}
            >
              <Icon className="size-3.5" />
              <span>{t(tool.labelKey)}</span>
            </button>
          );
        })}
      </nav>

      {activeTool && (
        <button
          type="button"
          onClick={() => setActiveTool(null)}
          className="absolute right-3 top-14 z-40 hidden rounded-full p-1.5 text-neutral-500 hover:bg-neutral-100 md:block"
          title={t("app.close")}
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

const HANDLE_POS = {
  nw: "-top-1.5 -left-1.5 cursor-nwse-resize",
  n: "-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize",
  ne: "-top-1.5 -right-1.5 cursor-nesw-resize",
  e: "top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize",
  se: "-bottom-1.5 -right-1.5 cursor-nwse-resize",
  s: "-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize",
  sw: "-bottom-1.5 -left-1.5 cursor-nesw-resize",
  w: "top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize",
};

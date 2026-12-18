import React, { useCallback, useEffect, useRef, useState } from "react";
import { Eraser } from "lucide-react";
import { t } from "../i18n";
import { cn } from "../lib/utils";
import { previousVersionIndex, toImageCoords } from "../lib/imageEditor";
import CanvasImageToolsBubble from "./CanvasImageToolsBubble";

const BUTTON_BASE =
  "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40";
const BUTTON_OUTLINE = `${BUTTON_BASE} border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100`;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Binary PNG (base64, no prefix) for the edit API: white where the user painted, black elsewhere.
function maskToBase64(maskCanvas) {
  if (!maskCanvas || !maskCanvas.width || !maskCanvas.height) return null;
  const { width: w, height: h } = maskCanvas;
  const src = maskCanvas.getContext("2d").getImageData(0, 0, w, h).data;
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d");
  const dst = ctx.createImageData(w, h);
  for (let i = 0; i < src.length; i += 4) {
    const v = src[i + 3] > 0 ? 255 : 0;
    dst.data[i] = v;
    dst.data[i + 1] = v;
    dst.data[i + 2] = v;
    dst.data[i + 3] = 255;
  }
  ctx.putImageData(dst, 0, 0);
  return out.toDataURL("image/png").split(",")[1] || null;
}

/**
 * Canvas image viewer. Edits are requested in the Canvas chat, not here.
 * The brush marks the area for the next chat request: `onMaskChange(maskBase64 | null)` sends it up.
 * `onChange(dataUrl)` persists the current version to the chat.
 */
export default function CanvasImageEditor({ imageUrl, title, onChange, onNotify, onMaskChange }) {
  const [timeline, setTimeline] = useState(() => ({ history: [imageUrl], index: 0 }));
  const currentImage = timeline.history[timeline.index];
  const canUndo = timeline.index > 0;
  const canRedo = timeline.index < timeline.history.length - 1;

  const [isComparing, setIsComparing] = useState(false);
  const [brushOn, setBrushOn] = useState(false);
  const [brushSize, setBrushSize] = useState(40);
  const [hasMask, setHasMask] = useState(false);
  const [cursorPos, setCursorPos] = useState({ x: -100, y: -100, visible: false });

  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const maskCanvasRef = useRef(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef(null);

  const clearMask = useCallback(() => {
    const mask = maskCanvasRef.current;
    if (mask) mask.getContext("2d").clearRect(0, 0, mask.width, mask.height);
    setHasMask(false);
    onMaskChange?.(null);
  }, [onMaskChange]);

  // A new version of the image (from the chat or undo/redo) starts with an empty mask.
  useEffect(() => {
    clearMask();
  }, [currentImage, clearMask]);

  const goTo = (nextIndex) => {
    if (nextIndex < 0 || nextIndex >= timeline.history.length) return;
    setTimeline((prev) => ({ ...prev, index: nextIndex }));
    onChange?.(timeline.history[nextIndex]);
  };

  const toggleBrush = () => setBrushOn((on) => !on);

  // Draw the shown version (the previous one while "Comparar" is held) and size the mask to it.
  const shownSrc = isComparing ? timeline.history[previousVersionIndex(timeline.index)] : currentImage;
  useEffect(() => {
    let cancelled = false;
    loadImage(shownSrc).then((img) => {
      if (cancelled || !canvasRef.current) return;
      canvasRef.current.width = img.width;
      canvasRef.current.height = img.height;
      // Resetting a canvas's size clears it, so the mask is only resized when the image size changes.
      const mask = maskCanvasRef.current;
      if (mask && (mask.width !== img.width || mask.height !== img.height)) {
        mask.width = img.width;
        mask.height = img.height;
      }
      canvasRef.current.getContext("2d").drawImage(img, 0, 0);
    });
    return () => {
      cancelled = true;
    };
  }, [shownSrc]);

  // Shortcuts: Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z undo and redo, [ and ] change the brush size.
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || e.target?.isContentEditable) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        goTo(timeline.index + (e.shiftKey ? 1 : -1));
      } else if (brushOn && (e.key === "[" || e.key === "]")) {
        setBrushSize((s) => Math.min(120, Math.max(8, s + (e.key === "]" ? 6 : -6))));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const handleDownload = () => {
    const link = document.createElement("a");
    link.href = currentImage;
    link.download = `${(title || "imagem-canvas").toLowerCase().replace(/\s+/g, "-")}.png`;
    link.click();
    onNotify?.(t("imageEditor.toast.exported"), "", "success");
  };

  const pointerPosition = (e) => {
    const mask = maskCanvasRef.current;
    const point = e.touches ? e.touches[0] : e;
    return toImageCoords(point.clientX, point.clientY, mask?.getBoundingClientRect(), mask?.width, mask?.height);
  };

  const drawStroke = (x1, y1, x2, y2) => {
    const mask = maskCanvasRef.current;
    if (!mask) return;
    const displayWidth = mask.getBoundingClientRect().width || mask.width;
    const ctx = mask.getContext("2d");
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = brushSize * (mask.width / displayWidth);
    ctx.strokeStyle = "rgba(23, 23, 23, 0.38)";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
    setHasMask(true);
  };

  const startDrawing = (e) => {
    if (!brushOn) return;
    const { x, y } = pointerPosition(e);
    isDrawingRef.current = true;
    lastPointRef.current = { x, y };
    drawStroke(x, y, x, y);
  };

  const moveDrawing = (e) => {
    if (brushOn) {
      const point = e.touches ? e.touches[0] : e;
      setCursorPos({ x: point.clientX, y: point.clientY, visible: true });
    }
    if (!isDrawingRef.current || !lastPointRef.current) return;
    const { x, y } = pointerPosition(e);
    drawStroke(lastPointRef.current.x, lastPointRef.current.y, x, y);
    lastPointRef.current = { x, y };
  };

  const stopDrawing = () => {
    if (isDrawingRef.current) onMaskChange?.(maskToBase64(maskCanvasRef.current));
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };

  return (
    <div ref={rootRef} className="relative flex h-full min-h-[60dvh] w-full flex-col overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50">
      <main className="flex flex-1 items-center justify-center overflow-hidden p-6 pb-20">
        <div className="relative flex items-center justify-center">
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
              brushOn && !isComparing ? "pointer-events-auto cursor-none" : "pointer-events-none",
              isComparing && "hidden"
            )}
          />
        </div>
      </main>

      {brushOn && cursorPos.visible && (
        <div
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded-full border border-neutral-900 bg-white/20"
          style={{ left: cursorPos.x, top: cursorPos.y, width: brushSize, height: brushSize }}
        />
      )}

      <CanvasImageToolsBubble
        containerRef={rootRef}
        brushOn={brushOn}
        onToggleBrush={toggleBrush}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={() => goTo(timeline.index - 1)}
        onRedo={() => goTo(timeline.index + 1)}
        onCompareChange={setIsComparing}
        onExport={handleDownload}
      />

      <div className="absolute bottom-3 left-1/2 z-40 flex w-[94%] max-w-xl -translate-x-1/2 flex-wrap items-center justify-between gap-2 rounded-full border border-neutral-200 bg-white/95 px-3 py-2 shadow-sm backdrop-blur">
        <span className="text-xs text-neutral-500">{t("imageEditor.hint")}</span>
        <div className="flex items-center gap-1.5">
          {brushOn && (
            <label className="flex items-center gap-2 text-xs text-neutral-500">
              {t("imageEditor.brushSize", { n: brushSize })}
              <input
                type="range"
                min={8}
                max={120}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="w-24 accent-neutral-900"
              />
            </label>
          )}
          {hasMask && (
            <button type="button" className={BUTTON_OUTLINE} onClick={clearMask}>
              <Eraser className="size-3.5" />
              {t("imageEditor.clearMask")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

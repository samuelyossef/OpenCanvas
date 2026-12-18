import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Brush, Download, Eye, Redo2, SlidersHorizontal, Undo2 } from "lucide-react";
import { t } from "../i18n";
import { cn } from "../lib/utils";

const BUBBLE_SIZE = 48; // px, main button
const ITEM_SIZE = 40; // px, each tool
const RADIUS = 92; // px, distance from the bubble centre to each tool
const EDGE = 8; // px, minimum gap kept to the editor edge while dragging
const DRAG_THRESHOLD = 5; // px, movement before a press counts as a drag
const ANGLES = [90, 112.5, 135, 157.5, 180]; // degrees, fan from straight up to straight left

/**
 * Floating, draggable tool bubble for the Canvas image editor.
 * Press and drag to move it inside `containerRef`; a short click opens a radial menu of tools.
 * "Comparar" only shows the previous version while it is held (`onCompareChange(true|false)`).
 */
export default function CanvasImageToolsBubble({
  containerRef,
  brushOn,
  onToggleBrush,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onCompareChange,
  onExport,
}) {
  const bubbleRef = useRef(null);
  const dragRef = useRef(null);
  const draggedRef = useRef(false);
  const [pos, setPos] = useState(null); // {x, y} inside the container; null = default corner
  const [open, setOpen] = useState(false);
  const [fan, setFan] = useState({ left: true, up: true });

  // Click outside closes the menu, like the other panels of the app.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!bubbleRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const clamp = (x, y) => {
    const box = containerRef.current?.getBoundingClientRect();
    if (!box) return { x, y };
    const maxX = Math.max(EDGE, box.width - BUBBLE_SIZE - EDGE);
    const maxY = Math.max(EDGE, box.height - BUBBLE_SIZE - EDGE);
    return {
      x: Math.min(Math.max(EDGE, x), maxX),
      y: Math.min(Math.max(EDGE, y), maxY),
    };
  };

  // Open the menu towards the free side of the editor: left if the bubble is on the right, up if it is low.
  const measureFan = () => {
    const box = containerRef.current?.getBoundingClientRect();
    const r = bubbleRef.current?.getBoundingClientRect();
    if (!box || !r) return;
    setFan({
      left: r.left + r.width / 2 - box.left > box.width / 2,
      up: r.top + r.height / 2 - box.top > box.height / 2,
    });
  };

  const handlePointerDown = (e) => {
    if (e.button > 0 || !containerRef.current || !bubbleRef.current) return;
    const bubbleRect = bubbleRef.current.getBoundingClientRect();
    const containerRect = containerRef.current.getBoundingClientRect();
    dragRef.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origin: { x: bubbleRect.left - containerRect.left, y: bubbleRect.top - containerRect.top },
    };
    draggedRef.current = false;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!draggedRef.current && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    draggedRef.current = true;
    setPos(clamp(drag.origin.x + dx, drag.origin.y + dy));
  };

  const handlePointerUp = (e) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    dragRef.current = null;
    if (draggedRef.current) return;
    if (open) {
      setOpen(false);
    } else {
      measureFan();
      setOpen(true);
    }
  };

  const items = [
    { key: "brush", icon: Brush, label: t("imageEditor.brush"), active: brushOn, onClick: onToggleBrush },
    { key: "compare", icon: Eye, label: t("imageEditor.compare"), disabled: !canUndo, hold: true },
    { key: "undo", icon: Undo2, label: t("imageEditor.undo"), disabled: !canUndo, onClick: onUndo },
    { key: "redo", icon: Redo2, label: t("imageEditor.redo"), disabled: !canRedo, onClick: onRedo },
    {
      key: "export",
      icon: Download,
      label: t("imageEditor.export"),
      onClick: () => {
        onExport();
        setOpen(false);
      },
    },
  ];

  const offsetFor = (index) => {
    const rad = (ANGLES[index] * Math.PI) / 180;
    const x = (fan.left ? 1 : -1) * RADIUS * Math.cos(rad);
    const y = (fan.up ? -1 : 1) * RADIUS * Math.sin(rad);
    return { x, y };
  };

  return (
    <div
      ref={bubbleRef}
      className={cn("absolute z-40 size-12", !pos && "right-4 bottom-20")}
      style={pos ? { left: pos.x, top: pos.y } : undefined}
    >
      <AnimatePresence>
        {open &&
          items.map((item, index) => {
            const Icon = item.icon;
            const offset = offsetFor(index);
            const offsetLeft = BUBBLE_SIZE / 2 - ITEM_SIZE / 2;
            return (
              <motion.button
                key={item.key}
                type="button"
                aria-label={item.label}
                title={item.label}
                aria-pressed={item.key === "brush" ? brushOn : undefined}
                disabled={item.disabled}
                onClick={item.hold ? undefined : item.onClick}
                onPointerDown={item.hold ? () => onCompareChange?.(true) : undefined}
                onPointerUp={item.hold ? () => onCompareChange?.(false) : undefined}
                onPointerLeave={item.hold ? () => onCompareChange?.(false) : undefined}
                onPointerCancel={item.hold ? () => onCompareChange?.(false) : undefined}
                initial={{ opacity: 0, x: 0, y: 0, scale: 0.5 }}
                animate={{ opacity: 1, x: offset.x, y: offset.y, scale: 1 }}
                exit={{ opacity: 0, x: 0, y: 0, scale: 0.5 }}
                transition={{ type: "spring", stiffness: 420, damping: 28, delay: index * 0.02 }}
                style={{ left: offsetLeft, top: offsetLeft, width: ITEM_SIZE, height: ITEM_SIZE }}
                className={cn(
                  "absolute grid place-items-center rounded-full border shadow-md transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                  item.active
                    ? "border-neutral-900 bg-neutral-900 text-white"
                    : "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900"
                )}
              >
                <Icon className="size-4" />
              </motion.button>
            );
          })}
      </AnimatePresence>

      <button
        type="button"
        aria-label={t("imageEditor.tools")}
        aria-expanded={open}
        title={t("imageEditor.tools")}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
        className="grid size-12 cursor-grab touch-none place-items-center rounded-full bg-neutral-900 text-white shadow-[0_14px_34px_-8px_rgb(0_0_0/0.38)] transition-transform select-none hover:scale-105 active:scale-95 active:cursor-grabbing"
      >
        <SlidersHorizontal className="size-5" />
      </button>
    </div>
  );
}

// Pure helpers for the Canvas image editor. No DOM access here, so they can be tested with node:test.

// Visual presets for "Mudar de estilo". Each filter receives the intensity from 0 to 1.
export const STYLE_PRESETS = [
  {
    id: "watercolor",
    labelKey: "imageEditor.style.watercolor",
    filter: (i) =>
      `saturate(${1 + i * 0.6}) contrast(${1 - i * 0.12}) brightness(${1 + i * 0.08}) sepia(${i * 0.18})`,
    thumbFilter: "saturate(1.6) contrast(0.88) brightness(1.08) sepia(0.18)",
  },
  {
    id: "3d-render",
    labelKey: "imageEditor.style.render3d",
    filter: (i) => `contrast(${1 + i * 0.28}) saturate(${1 + i * 0.35}) brightness(${1 + i * 0.04})`,
    thumbFilter: "contrast(1.28) saturate(1.35) brightness(1.04)",
  },
  {
    id: "anime",
    labelKey: "imageEditor.style.anime",
    filter: (i) =>
      `saturate(${1 + i * 0.9}) contrast(${1 + i * 0.2}) brightness(${1 + i * 0.06}) hue-rotate(${i * 6}deg)`,
    thumbFilter: "saturate(1.9) contrast(1.2) brightness(1.06) hue-rotate(6deg)",
  },
  {
    id: "oil",
    labelKey: "imageEditor.style.oil",
    filter: (i) =>
      `contrast(${1 + i * 0.35}) sepia(${i * 0.35}) saturate(${1 + i * 0.4}) brightness(${1 - i * 0.04})`,
    thumbFilter: "contrast(1.35) sepia(0.35) saturate(1.4) brightness(0.96)",
  },
  {
    id: "minimal",
    labelKey: "imageEditor.style.minimal",
    filter: (i) => `grayscale(${i * 0.95}) contrast(${1 + i * 0.22}) brightness(${1 + i * 0.06})`,
    thumbFilter: "grayscale(0.95) contrast(1.22) brightness(1.06)",
  },
];

export const ASPECT_RATIOS = [
  { id: "original", label: "Original", ratio: null },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "4:5", label: "4:5", ratio: 4 / 5 },
  { id: "9:16", label: "9:16", ratio: 9 / 16 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
];

// Keyword-based placeholder for "Descrever" until the Nano Banana 3 call is wired in.
export function resolvePromptFilter(text) {
  const t = String(text || "").toLowerCase();
  if (t.includes("pôr do sol") || t.includes("por do sol") || t.includes("quente") || t.includes("dourad")) {
    return "sepia(0.35) saturate(1.45) brightness(1.03) contrast(1.08)";
  }
  if (t.includes("noite") || t.includes("escuro") || t.includes("frio") || t.includes("azul")) {
    return "brightness(0.76) contrast(1.22) saturate(1.1) hue-rotate(18deg)";
  }
  if (t.includes("preto e branco") || t.includes("pb") || t.includes("mono") || t.includes("cinza")) {
    return "grayscale(1) contrast(1.2)";
  }
  if (t.includes("vibrante") || t.includes("colorid") || t.includes("vivo")) {
    return "saturate(1.75) contrast(1.12)";
  }
  if (t.includes("luz") || t.includes("claro") || t.includes("manhã") || t.includes("brilho")) {
    return "brightness(1.16) contrast(1.05) saturate(1.08)";
  }
  return "contrast(1.1) saturate(1.18) brightness(1.02)";
}

// Scale factors that make the image fit an aspect ratio by extending one side.
// Returns { w, h } where each value is >= 1 and multiplies the current size.
export function aspectScaleFor(width, height, ratio) {
  if (!ratio || !width || !height) return { w: 1, h: 1 };
  const current = width / height;
  if (ratio > current) return { w: round2(ratio / current), h: 1 };
  return { w: 1, h: round2(current / ratio) };
}

export function clampScale(value, min = 1, max = 1.9) {
  return Math.min(max, Math.max(min, round2(value)));
}

// Adds a history entry, dropping any redo steps after the current index.
export function pushHistoryEntry(history, index, entry) {
  return { history: [...history.slice(0, index + 1), entry], index: index + 1 };
}

// Canvas-to-image coordinates from a pointer position inside the displayed element.
export function toImageCoords(clientX, clientY, rect, imageWidth, imageHeight) {
  if (!rect || !rect.width || !rect.height) return { x: 0, y: 0 };
  return {
    x: ((clientX - rect.left) / rect.width) * imageWidth,
    y: ((clientY - rect.top) / rect.height) * imageHeight,
  };
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

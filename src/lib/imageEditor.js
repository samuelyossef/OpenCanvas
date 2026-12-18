// Pure helpers for the Canvas image editor. No DOM access here, so they can be tested with node:test.

// Adds a history entry, dropping any redo steps after the current index.
export function pushHistoryEntry(history, index, entry) {
  return { history: [...history.slice(0, index + 1), entry], index: index + 1 };
}

// Canvas pointer position converted to image pixels, from a rect of the displayed element.
export function toImageCoords(clientX, clientY, rect, imageWidth, imageHeight) {
  if (!rect || !rect.width || !rect.height) return { x: 0, y: 0 };
  return {
    x: ((clientX - rect.left) / rect.width) * imageWidth,
    y: ((clientY - rect.top) / rect.height) * imageHeight,
  };
}

// The version shown while "Comparar" is held: the one before the current, or the current when there is none.
export function previousVersionIndex(index) {
  return index > 0 ? index - 1 : index;
}

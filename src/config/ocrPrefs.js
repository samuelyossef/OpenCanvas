// Preference for the local OCR (PaddleOCR in the browser), saved in localStorage.
// On by default: the OCR only runs for images and for PDF pages without a text layer.
const KEY = "espaco-branco:ocr-enabled";

export function getOcrEnabled() {
  try {
    const v = window.localStorage.getItem(KEY);
    return v === null ? true : v === "true";
  } catch {
    return true;
  }
}

export function setOcrEnabled(enabled) {
  try {
    window.localStorage.setItem(KEY, enabled ? "true" : "false");
  } catch {
    /* armazenamento indisponível */
  }
}

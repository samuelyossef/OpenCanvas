// Local OCR with PaddleOCR.js (Apache 2.0), loaded only when an attachment needs it.
// The SDK (about 24 MB unpacked, plus the ONNX model) is imported dynamically, so it stays out of
// the first load of the app. Inference runs in the SDK's own Web Worker, away from the UI thread.
//
// Model: PP-OCRv6 tiny (detection and recognition). The model files are downloaded by the SDK on
// first use, from the source it configures. Their license is still to be checked (see the PR).

const DET_MODEL = "PP-OCRv6_tiny_det";
const REC_MODEL = "PP-OCRv6_tiny_rec";

let enginePromise = null;

/** Creates the OCR engine once and reuses it. A failed start is not cached, so a retry can work. */
export function loadOcrEngine() {
  if (!enginePromise) {
    enginePromise = (async () => {
      const { PaddleOCR } = await import("@paddleocr/paddleocr-js");
      return PaddleOCR.create({
        textDetectionModelName: DET_MODEL,
        textRecognitionModelName: REC_MODEL,
        worker: true,
      });
    })().catch((err) => {
      enginePromise = null;
      throw new Error("não consegui carregar o OCR local. Verifique a conexão e tente de novo.", { cause: err });
    });
  }
  return enginePromise;
}

/**
 * Reads the text of one image (a Blob, File or canvas).
 * Resolves with [{ text, score }] in reading order, empty when there is no text.
 */
export async function recognizeImage(source) {
  const engine = await loadOcrEngine();
  const [result] = await engine.predict(source);
  return (result?.items ?? [])
    .filter((item) => String(item.text ?? "").trim() !== "")
    .map((item) => ({ text: item.text, score: Number(item.score) }));
}

/** Frees the engine and its worker. The next OCR call starts it again. */
export async function disposeOcrEngine() {
  const pending = enginePromise;
  enginePromise = null;
  if (!pending) return;
  try {
    const engine = await pending;
    await engine.dispose();
  } catch {
    /* já estava indisponível */
  }
}

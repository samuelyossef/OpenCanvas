// Which stored document an attachment of a sent message opens. Pure: no browser APIs.
import { isCanvasDocumentFile } from "./canvasDocumentText.js";

/** True for the attachments that have a view of their own: PDF and the other documents the Canvas opens. */
export const hasDocumentView = (attachment) => isCanvasDocumentFile(attachment);

/**
 * The stored document of the files sent with the message `messageId`, or null. The key is saved on the
 * answer to that message, so it is looked for up to the next message of the person.
 */
export function attachmentDocumentKey(messages = [], messageId) {
  const at = messages.findIndex((m) => m.id === messageId);
  if (at < 0) return null;
  for (const message of messages.slice(at)) {
    if (message !== messages[at] && message.role === "user") break;
    if (message.documentKey) return message.documentKey;
  }
  return null;
}

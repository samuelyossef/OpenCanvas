// What the attached files mean for the choice of skill. Shared by the chat (App.jsx) and the model call (gemini.js).
import { isWorkbookFile } from "./canvasWorkbook.js";
import { getFileDescriptor } from "./utils.js";

/** Skills whose answer needs room: the brief spreadsheet rule of the chat would cut it short. */
const DETAILED_SKILLS = new Set(["deep_data_analysis", "document_comparison"]);

export const isDetailedSkill = (skillId) => DETAILED_SKILLS.has(skillId);

/** { hasTabularData, hasPdf, documentCount }: images and audio are not documents to compare. */
export function chatSkillContext(files = []) {
  const list = Array.from(files || []);
  const categories = list.map((file) => getFileDescriptor(file).category);
  return {
    hasTabularData: categories.some((c) => c === "csv" || c === "json") || list.some(isWorkbookFile),
    hasPdf: categories.includes("pdf"),
    documentCount: categories.filter((c) => c !== "image" && c !== "audio").length,
  };
}

/** Sent to the model with a spreadsheet question in the normal chat. The chat shows short text, except for a detailed skill. */
export function workbookChatRule(skillId = null) {
  const format = isDetailedSkill(skillId)
    ? "Follow the active skill. Short summary tables are fine; do not list every row. "
    : "Reply in brief plain prose with the key figures. Do not write Markdown tables or lists of every row. Use a ```chart block only if the user asks for a chart. ";
  return (
    "[Spreadsheet attached in the normal chat] Answer the question using the data of the attached spreadsheet. " +
    format +
    "The user can open the full spreadsheet in the Canvas."
  );
}

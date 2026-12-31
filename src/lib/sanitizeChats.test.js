import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeChatsForStorage } from "./utils.js";

test("what the chat shows survives a reload; image bytes do not", () => {
  const kept = {
    attachments: [{ name: "a.csv", label: "CSV" }],
    editedAt: 1,
    dismissedCanvasPrompt: true,
    isResearchArtifact: true,
    researchPlan: { question: "q", subquestions: [] },
    researchDocKey: "doc",
    documentKey: "doc",
    pdfPages: true,
    sources: [{ index: 1, uri: "doc:a.pdf#1", excerpt: "x" }],
    researchQuestion: "q",
    agentSteps: [{ tool_call_id: "agent-0", status: "done" }],
    chartAllowed: false,
  };
  const ocrPages = [{ fileName: "a.pdf", page: 1 }];
  const [chat] = sanitizeChatsForStorage([
    { id: "c", messages: [{ id: "m", ...kept, generatedImageBase64: "AAAA" }], canvasData: { ocrPages } },
  ]);
  const [message] = chat.messages;
  for (const [key, value] of Object.entries(kept)) assert.deepEqual(message[key], value, key);
  assert.equal("generatedImageBase64" in message, false);
  assert.deepEqual(chat.canvasData.ocrPages, ocrPages);
});

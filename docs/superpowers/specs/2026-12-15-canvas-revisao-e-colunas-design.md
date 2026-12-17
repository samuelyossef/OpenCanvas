# Canvas: review, smart columns and comparison — design

Date: 2026-12-15
Status: approved in conversation (integrated plan)

## Intent

Turn the Canvas from an editor that rewrites the whole document into a review bench: judge each item (spreadsheet row or paragraph), compare it with the original and apply only what is approved. The reference case is accounting review with Jev: one question per transaction, confidence per answer, divergences first, uncertainty goes to a person, nothing changes on its own.

## Capabilities and phases

1. **Base** — Canvas versions, undo and comparison with the previous version.
2. **Smart column** — fill or review a spreadsheet column by evaluating each row separately, with presets (Urgency, Category, Yes/No) and a free rule with an approved plan.
3. **Document** — per-paragraph suggestions with reason and diff, accept/reject, bulk replacement with preview.
4. **Spreadsheets** — create a spreadsheet, create from an instruction and bulk transformations.
5. **Compare files** — optional, two uploads.

## Architecture

- `src/lib/canvasVersions.js` (pure): snapshots pruned by count and size.
- `src/lib/textDiff.js` (pure): line diff by LCS, with a summary.
- `src/lib/canvasSpreadsheet.js`: read a table and write a column in Markdown.
- `src/services/columnFill.js` (pure): plan, questions, verdict, CSV, row state.
- `src/services/decisionsClient.js`: Decisions on OpenRouter or Gemini, normalized response.
- `src/services/columnFillPlan.js`: free rule → JSON plan (one text call).
- `src/components/CanvasComparePanel.jsx`: history, diff and restore.
- `src/components/ColumnFillPanel.jsx`: rule, plan, progress, review table, apply, export CSV and undo.

## Decisions

- New column by default; overwriting requires confirmation.
- Presets do not spend a planning call; a free rule shows the plan first.
- Verdict "needs a human" when confidence < 0.50, tie < 0.15, or the question "is there enough information?" < 0.5.
- The score becomes a label by the highest-probability bucket; the expected score appears as a detail.
- One decision call per row, 3 in parallel, cap of 200 rows per round.
- An isolated failure becomes "error" and the round continues; 401 and cancellation stop everything.
- Without an OpenRouter decisions key/model, it uses Gemini; with neither, it warns.
- Automatic snapshots on quick action, Canvas chat, review application and restore; manual editing uses "Save version".
- Versions live in `canvasData.versions`, pruned (6 per conversation and a character budget) and persisted by `sanitizeChatsForStorage`.

## Non-goals

- Rewriting everything automatically without approval.
- Rules that depend on other rows (duplicates, totals) in v1.
- Syncing with QuickBooks/Xero; the input is a Canvas table.
- Sending document content to any service beyond the judgment call.

## Acceptance

- Compare shows only what changed; restore returns to the exact content.
- A 30-row table → Urgency column applied, uncertain rows marked, undo works.
- Cancelling midway writes nothing; 401 stops with a clear message.
- A Gemini-only round works.
- `npm test` and `npm run build` are green.

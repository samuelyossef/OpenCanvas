# User guide

This guide explains what you can do in espaço.branco, screen by screen. For installing the app and adding your keys, see the [README](../README.md). For how the code is organized, see [ARCHITECTURE.md](./ARCHITECTURE.md).

## Before you start

You need at least one key. Add it in **Settings**:

- **Gemini** (required for most features): a key from [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
- **OpenRouter** (optional): a key from [openrouter.ai/keys](https://openrouter.ai/keys), to choose other models for each function.
- **Composio** (optional): a project key from [composio.dev](https://composio.dev), to connect apps such as Notion, Slack and GitHub.

Keys stay in your browser. Nothing is sent to a server of this project.

The interface is in English, Portuguese and Spanish. Change the language in the header. The assistant answers in the language of your last message.

## Chat

Type in the composer at the bottom and press send.

- **Attachments:** drag or pick a file with the attach button. Supported files include PDF, Word, Excel, CSV, Markdown, plain text and images. Scanned pages are read with on-device OCR.
- **Long documents:** the assistant searches the attached documents for the passages that answer your question, and cites them. Each citation is a numbered reference: hover or tap it to see the source passage, and use **View original** to open the PDF at that page. With Decisions on, each reference also says whether the source confirms the sentence; a dashed amber outline means no confirmation was found in that passage.
- **Fields from documents:** in the Canvas, **Extract fields** reads the fields you name (such as supplier, total and due date) from several invoices or contracts and builds a table, one row per file. It needs OpenRouter. The files are read on your computer and only their text is sent, after you click **Extract**. Amber values are uncertain and stay blank in the Canvas; check them on the page linked beside the value.
- **Model and provider:** the composer remembers the provider and model you last chose. Leave the choice on automatic and the app picks a model for each message through the Decisions API.
- **Reasoning and agents:** deep reasoning and background agents turn on only when a task needs them.
- **Web search:** the chat can search the web when the answer needs current information. Sources appear under the answer.
- **Images:** ask for an image, or for an edit of one you attached. Image generation uses the Nano Banana models on Gemini, or the models you chose on OpenRouter.
- **Voice input:** use the microphone button in the composer to dictate a message.
- **Charts:** the chat draws a chart only when you ask for one or when the data clearly calls for it.

Conversations are stored in your browser.

## Canvas

The Canvas is a full-screen workspace for one document or spreadsheet. Open it from a message or from an attachment.

- **Documents:** edit text directly, or ask the chat for changes. Export to Markdown.
- **Chat and edits:** the Canvas chat keeps the conversation separate from the edits. Ask a question and the answer stays in the chat; ask for a change and the document is updated.
- **Spreadsheets:** open spreadsheets such as `.xlsx` and `.csv`, edit cells and format them, and export as CSV. Ask the chat to add columns, compute totals or fill a column from a prompt. **Fill column** classifies each row as one of your options, yes or no, or a score; it shows the estimated cost first and leaves uncertain cells for you.
- **Versions:** each save can be kept as a version. Compare two versions side by side and restore one.
- **Original document:** when a Canvas document came from a PDF, **View original** opens the PDF beside the text, with the cited passage marked.

## Deep Research

Deep Research runs a multi-step research task: it plans the questions, searches the web and the attached documents, writes a report, and checks that the citations point to real sources. Each source keeps only the sentences that support a claim. The steps appear while the run is working.

After the plan is ready, the run pauses: check the sub-questions and press **Resume research** to run the searches. Broad plans ask you to confirm the number of parallel searches first. Deep Research takes several minutes and uses your model quota for each step, so use it when you want a sourced report rather than a quick answer.

## Spreadsheets in the chat

When you send a spreadsheet to the normal chat, you get a short written summary and the option to open it in the Canvas. Open it to see the whole table, and to edit it through the chat. 
## Agents and skills

In **Settings > Agents & Skills**, each agent is a set of instructions that loads only when the message asks for it. Turn any of them off one by one.

| Agent | Use it for |
| --- | --- |
| Gemini developer | Code that uses the current Gemini SDK and API. |
| Research | Sourced comparisons and structured reports. |
| Data analyst | Questions and calculations on Excel, CSV and JSON. |
| Deep data analysis | Data quality, trends, segments, anomalies and recommendations from a spreadsheet or dataset. |
| Data charts | Bar, line, area and pie charts from your data, and reading a chart you send. |
| Document comparison | What changed, differs or is missing between two or more documents. |
| Editorial writer | Articles, essays and strategic plans. |
| Spreadsheet builder | New spreadsheets with typed columns and clear formulas. |
| Formal document | Minutes, letters, proposals and technical reports. |
| Presentation outline | Slide-by-slide outlines with speaker notes. |
| Proofreading | Spelling, grammar and clarity, keeping your voice. |
| Translation | Faithful translation that keeps formatting, names, code and links. |
| People and HR | Hiring, onboarding, reviews, internal policies and pay bands. |
| Visual design | Concept, palette, typography and layout of a piece. |
| Finance and accounting | Month-end close, reconciliations, statements and variance analysis. |
| Skill creator | New skills, improvements and test cases. |
| PDF reader | Passages by page, and marks or form fields for you to apply. |
| Unified search | One question across attachments, the web and connected apps. |

You can also write your own rules for the assistant in **Settings > Instructions**. They apply to every conversation.

## Connected apps (Composio)

Add your Composio project key in **Settings > Connected apps**, then press **Connect** for each app. The link opens in a new tab. When you come back, the list refreshes.

With the local agent server running (see the README), the assistant can do longer tasks in your connected apps, such as reading a mailbox or summarizing a repository. It waits for your approval before it creates, sends, changes or deletes anything.

## Notifications

The app shows a notification only when something needs your attention: an error or a warning. Actions you take in the chat or the Canvas do not create notifications. The full history is on the notifications page, which keeps the last 200 items in your browser.

## Privacy

- Keys are stored only in your browser's `localStorage`.
- Prompts, attachments and images go to the model provider you chose (Gemini, OpenRouter, or a provider it routes to). They are not sent to this project.
- Connected-app calls go to Composio and to the apps you connected.
- Attached PDFs are kept in your browser's IndexedDB. Clearing the site data removes them.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| "Invalid key" or a 401 error | The key is wrong, was revoked, or belongs to another account. The app stops the request and does not try fallback models. |
| Rate limit or quota error | Wait, or choose another model or provider in **Settings > Models and routers**. |
| A scanned PDF has no text | Make sure the page is clear. OCR runs in the browser and can take a while on long files. |
| A citation does not open the original | The file name must match an attached file. Attach the PDF again if the browser storage was cleared. |
| Connected apps do nothing | Check that the Composio key is saved, the app is connected, and the local agent server is running for background tasks. |

If something else goes wrong, open an issue with the steps to reproduce. Never include your keys or personal documents in screenshots or logs.

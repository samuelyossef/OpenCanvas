# Changelog

All notable changes to espaço.branco are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/) as described in [docs/RELEASING.md](./docs/RELEASING.md).

## [Unreleased]

### Added

- **Extract fields from documents:** with OpenRouter, the Canvas reads fields you name (text, number or date) from PDF, Word, PowerPoint or text files and builds a table, one document per row. Values the model is unsure of are left blank, and a page link shows where each PDF value came from. The document text goes to OpenRouter (`cloudflare/clairic`, fallback `liquid/d1.2`), one request per document, billed to your key.
- **Decisions evaluation (development):** 90 labelled requests in Portuguese, English and Spanish (`evals/decisions-cases.json`) and the page `/?eval=decisions`, which compares the local rule with four models: accuracy by question and language, response time, cost and best threshold.
- **One Decisions module:** routing, research mode, research coverage and column filling follow the same rules. Only the active provider receives the content, each request has a time limit, and Logs show model, time and cost. Coverage and column filling now also work with Gemini. With OpenRouter active and no Decisions model chosen, `typesafe/jev-1.16` is used and billed to the OpenRouter key. Turning Decisions off applies to every automatic use.
- **Document comparison skill:** compares two or more documents (contracts, versions, proposals, reports, spreadsheets) and lists what changed, what differs and what is missing, with the source of each point.
- **Deep data analysis skill:** data quality, statistics, trends, segments, anomalies and recommendations from a spreadsheet or dataset. Its answer in the chat may have short tables and a chart.
- **Data charts skill:** chooses and writes bar, line, area and pie charts from the data in the conversation, and reads charts sent as an image or PDF.

### Changed

- **Structured Word and PowerPoint text in the Canvas:** a `.docx` keeps its headings (Heading and Título styles), lists and tables, which come out as Markdown tables. A `.pptx` shows each slide as a section, its title as a heading, its bullets as a list and its tables as Markdown tables. Old `.doc` files are still read approximately, without structure.
- **Fill column:** besides one of several options, it now answers yes or no, or gives a score over your levels. Uncertain cells are no longer written: they stay as they were (blank in a new column) and are highlighted for review. An estimate of calls, tokens and cost appears before it runs.
- **Citation check:** after an answer appears, Decisions marks each citation as confirmed by the source, not found in the passage, or not checked. The text is never changed. The cited sentences and passages go to the active provider, in one request billed to your key.
- **Search in long documents:** for a follow-up question on documents above 24,000 characters, Decisions reorders the 20 passages found by words and the best 6 go to the model. When none looks good, the question is rewritten once. In research, it also decides whether the documents answer a subquestion without the web. This sends more passages to the active provider and adds Decisions calls, billed to your key.
- **Routing in three languages:** Decisions now runs for every request in Portuguese, English or Spanish, not only for Portuguese task words. Only greetings, thanks and short acknowledgements skip it, as does the Image button. It is offered every skill that is on (before, seven), sees the last two messages of the person, and starts while attachments are read. This means more Decisions calls, billed to your key.
- **Vague edits in the Canvas:** a short request with nothing to act on, such as "Improve this." or "Mejora esto.", now gets the question about what to change in English and Spanish too.
- **Gemini Decision 2:** with Gemini active, Decisions uses `gemini-decision-2` instead of `gemini-decision-1`. The routing cuts were recalibrated on the 90 evaluation cases, for both providers: a skill now needs 0.90 confidence (was 0.60), the Canvas opens from 0.53 (was 0.68), and the Auto mode follows the complexity score from 0.75 confidence (was 0.65). Web and image are unchanged.

### Fixed

- **Privacy in Decisions:** column filling and the Deep Research coverage check now send the saved OpenRouter routing preferences, including zero data retention and no data collection.
- **Page and line citations:** marks such as "[p. 11, linha 8]" become clickable references that mark the cited line in the original, also when the answer is in another language than the document.
- **Sent files:** clicking a PDF or document sent in the chat opens its view.
- **Skill choice:** only what the person writes picks the skill. Rules, document passages and sheet cells that the app adds to the message no longer load an unrelated skill, and the "no chart" rule no longer turns on reasoning and a larger model for simple messages in Auto.
- **Excel and ODS files:** they now load the data skill and the Python sandbox (Gemini), like CSV and JSON.
- **Data with a topic:** a finance, HR or translation request with a spreadsheet attached loads the skill of that topic instead of the generic data analyst.
- **Proofreading and PDF reader skills:** "corrija este texto" loads the proofreading skill, requests about code do not, and words such as "significa" and "abril" no longer load the PDF reader.
- **Skills in the Canvas:** a skill no longer competes with the reply format that the Canvas needs.
- **Deep Research mode:** a decimal complexity score (such as 1.3) now goes to the nearest mode instead of the broad one, which makes the most calls.

## [1.2.0] - 2027-01-01

### Added

- **Skills for common tasks:** five new skills load on demand when the message asks for them: spreadsheets (planilhas), formal documents (atas, cartas, propostas), presentation outlines, text proofreading, and faithful translation. They appear in Settings and can be turned off one by one.
- **PDF reader skill:** a new skill finds and checks passages by page in attached PDFs, and prepares marks and form fields for the user to apply in a PDF reader. The app does not annotate, sign or fill PDFs itself, and it says so when asked. Adapted from the `pdf-viewer` plugin by Anthropic (Apache-2.0).
- **Finance and accounting skill:** a new skill loads when the message asks about month-end close, journal entries, reconciliations, financial statements, variance analysis or SOX testing. It works only with the data the user pastes or uploads; it does not reach an ERP or bank. It is adapted from the finance skills of Anthropic's knowledge-work-plugins (Apache License 2.0) and appears in Settings.
- **Skill creator:** a new skill helps create a skill, improve an existing one and build test cases to measure it. The app does not run those tests or measure variance by itself; results pasted in the chat are counted.
- **People and HR skill:** a new skill helps with hiring (interview plans, offer letters), onboarding, performance review structure, internal policies, pay bands, and people reports. It works only with what the user types or attaches; the app does not connect to HR systems. Adapted from the Human Resources plugin by Anthropic (Apache License 2.0); see [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
- **Unified search skill:** a skill for questions that span several sources (attachments, web and connected apps). It cites the source of each point and says when a connected app is missing. Adapted from Anthropic's enterprise-search plugin (Apache-2.0); see THIRD_PARTY_NOTICES.md.

- **Visual design skill:** a new skill defines the visual direction of a piece (identity, poster, banner, post, flyer): concept, palette with contrast checks, typography, layout and image notes. It delivers a specification or simple code, not the final design file. Written for the app from the ideas of Anthropic's `canvas-design` skill (Apache-2.0); see THIRD_PARTY_NOTICES.md.

### Changed

- **Document, slide and spreadsheet skills:** long documents are drafted section by section and checked as a reader would; presentation outlines suggest one layout and one visual per slide; spreadsheets keep inputs apart from formulas. Each skill says that the app does not create the .docx, .pptx or .xlsx file. Ideas taken from Anthropic's `docx`, `pptx`, `xlsx` and `doc-coauthoring` skills; see THIRD_PARTY_NOTICES.md.

### Fixed

- **Original PDF from a citation:** a citation that names a file a little differently from the attached PDF (case, accents, no extension) now opens that PDF at the cited page, instead of saying the original is not stored. With a single PDF in the conversation, any name for it opens that PDF.

## [1.1.0] - 2027-01-01

### Added

- **Attachments in the chat (RAG):** the first question about a long document gets the most relevant passages instead of the first 24,000 characters (#168). A follow-up question searches the whole document and spreads the passages across it when no word matches (#171), and a question that names a page uses that page (#161). Questions search up to four documents in the conversation (#164). TXT and Markdown files are indexed in the normal chat (#166).
- **Question rewrite on empty search:** when the search finds nothing, the model writes new search words once, and they are used only if they find passages (#167). File names in the question no longer block that rewrite (#172).
- **Deep Research uses attachments:** the planner knows the attachments, the full findings of the document are kept (#163), and the research searches the attached documents (#163, #164).

### Changed

- **Plurals in local search:** the local search matches plural words in Portuguese and English (#160).
- **Deep Research sources:** each source keeps only the sentences that cite it (#157).
- **Reasoning on demand:** the Research planner and searches run with low reasoning in Auto mode, while the synthesis and the models chosen by the user do not change (#165). The background agent runs with reasoning off unless the task needs it (#162).
- **Background agent without subagents:** background tasks run as one agent by default. Only the app tools (`app_search`, `app_read`, `app_write`) are offered to the model: Deep Agents' `task` delegation and file tools are hidden and refused if called. Every write still waits for approval in the task that asked for it.

## [1.0.0] - 2026-12-31

First public release. It collects everything that reached `main` after the initial `0.1.0` workspace, grouped by area. Pull request numbers refer to this repository.

### Added

- **Canvas opens spreadsheets and documents directly:** spreadsheets sent in the Canvas chat open in the Canvas, with cell editing (#129). Attached documents open in the Canvas viewer, with cited pages (#130, #133). Attached PDFs are kept in the browser's IndexedDB (#133). Opening a source by its text in the Canvas (#152).
- **References with a source card:** citations in the chat, Research and the Canvas are numbered references. Hovering, focusing or tapping one shows the site or file, the title and the passage behind the claim, with a link to the source or a button that opens the original document (#140). The chat sources are folded into a dropdown (#150).
- **Original document beside the text:** "View original" in a reference or in the Canvas opens the PDF in a side panel, at the cited page and with the cited passage marked, also on scanned pages read with OCR (#141, #143). The viewer has page thumbnails, zoom, rotation, search and download, and it runs in the browser.
- **Canvas chat matches the normal chat:** the Canvas chat carries the same behavior and citations as the normal chat, and the same layout (#146, #153, #154).
- **Notifications page:** only the relevant notifications are shown, and they have their own page (#145).
- **Scanned PDFs:** scanned pages are rendered and read with OCR. OCR failures are shown instead of hidden (#134, #135).
- **Deep Research:** multi-step research run as a LangGraph graph, with a source list and citation checks (#101). A dev-only evaluation page was added in #113.
- **Background agents (local only):** the optional local server (`server/`) runs agent tasks for connected apps, with approval for any change; tasks run inside the chat (#123).
- **Connected apps through Composio:** a thin Vercel function (`api/composio.js`) with the user's own key (#92), a full catalog with search (#97), Gmail in the chat (#103 to #107), and all connected apps, not only Gmail (#111).
- **OpenRouter** as an optional provider for chat, Canvas, images, voice and Decisions, with per-function fallbacks (earlier PRs, documented in the README).
- **Spreadsheets in the chat and in Canvas:** the chat can edit an open spreadsheet and shows only a summary of attached ones (#126, #127). Formatting bar for editable spreadsheets (#93).
- **Canvas versions:** explicit version saving and copy (#89), and replaced text is kept as a version (#90).
- **Language of the reply:** the model answers in the language of the user's message (#125).
- **Reasoning and agents on demand:** reasoning and tools are turned on only when the task needs them (#117, #121, #122).
- **Conversation memory:** long conversations are remembered and the context sent to the model is compacted (#114).

### Changed

- Keys in the browser are sent only in headers, never in URLs. The Composio function uses the key for one request and refuses requests from other origins.
- Connected Gemini Docs and Google Workspace MCP servers were removed; Composio apps replace them (#96).
- MCP servers are turned on only when a request needs them (#88).
- Attachments sent to Decisions are text only, to avoid 400 errors (#87).
- Chat and research fields keep their content after a reload (#124).
- Charts appear in the chat only when asked for or needed (#147).

### Removed

- The NVIDIA provider was added (#115, #116, #118, #119) and removed again (#120). Browsers that saved NVIDIA settings lose them on the next load, and the app falls back to Gemini.

### Fixed

- Composio errors show the reason for the refusal, and 403 is shown as forbidden (#94).
- Composio apps without managed sign-in are explained in the interface (#98, #100, #102).
- Source lines match without accents, and page sources point to the right page (#131).
- Undo works for spreadsheet edits in the Canvas (#132).
- Whole tables are cited, and the reply follows the language of the person's message (#134).
- The PDF reader was upgraded to pdfjs-dist 6.5 (#135).
- Questions about a page cite the table on that page, and file-only turns are answered in the chat's language (#136).
- Documents loaded with pdf.js 6 finish loading through their loading task (#138).
- Thinking is used only when a message needs a task, also with OpenRouter: a basic message no longer sends a reasoning setting, the same as with Gemini (#149).
- The first answer about attached documents cites its file and page, like the follow-up answers, and valid citations are no longer removed when one of the files is scanned (#144).
- An answer can no longer cite the pages of a long PDF that did not fit in the text sent to the model (#148).
- The original document marks the line with the cited label and value ("Total: R$ 37,50") when the sentence also mentions other lines (#148).
- An OpenRouter key pasted in the Gemini field is refused with a clear message, and one saved there before is no longer sent to Google (#148).
- Follow-up questions about an attached document keep working after a reload (#144).
- Replies in the Canvas chat show bold and other inline formatting instead of the Markdown marks (#154).
- Broken Canvas JSON replies are no longer shown in the chat (#151).
- The original PDF stays on the cited passage when frames are slow to render (#143).

### Development

- ESLint now ignores local folders, and the repository has a `CLAUDE.md` for coding agents (#95).
- Tests that check the Portuguese and Spanish strings match English keys and placeholders (#99).
- Dependency updates (#108, #110), and the `@embedpdf` packages are aligned to 2.15.1 (#142).
- Versioning and documentation: `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `docs/RELEASING.md` (#137).

## [0.1.0] (not released)

Initial internal version of the workspace, never published as a release: chat with Gemini and automatic model routing through the Decisions API, a Canvas for documents, Markdown and CSV export, table display, image generation and text-to-speech.

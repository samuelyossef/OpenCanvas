# Third-party notices

Some skills in the app (`src/config/agents.js`) are adapted from plugins in
[anthropics/knowledge-work-plugins](https://github.com/anthropics/knowledge-work-plugins),
pinned to commit `cda82fc853026cda5cfac488ea6d931cf5c89859`. That repository is licensed under the
Apache License, Version 2.0, Copyright Anthropic and contributors. The full license text is in
[LICENSES/Apache-2.0.txt](LICENSES/Apache-2.0.txt) and at <https://www.apache.org/licenses/LICENSE-2.0>.

| Skill (id) | Source in the upstream repository |
| --- | --- |
| Busca Unificada (`unified_search`) | `enterprise-search` |
| Leitor de PDF (`pdf_viewer`) | `pdf-viewer` |
| Finanças e contabilidade (`finance_accounting`) | `finance/skills` |
| Pessoas e RH (`hr_people`) | `human-resources` |

The app's skill texts were rewritten for this app. They describe only what the app can do (attachments,
web search, and apps connected through Composio), and drop the plugins' commands, connector placeholders
and interactive features. Changes are listed in CHANGELOG.md.

## Human Resources skill (Anthropic, Apache License 2.0)

The skill "Pessoas e RH" (`src/config/agents.js`, id `hr_people`, slug `recursos-humanos`) was adapted from the Human Resources plugin in [anthropics/knowledge-work-plugins](https://github.com/anthropics/knowledge-work-plugins/tree/cda82fc853026cda5cfac488ea6d931cf5c89859/human-resources), at commit `cda82fc853026cda5cfac488ea6d931cf5c89859`, copyright Anthropic.

That project is licensed under the Apache License, Version 2.0. The full text is in [LICENSES/Apache-2.0.txt](LICENSES/Apache-2.0.txt).

Changes from the original: the instructions were rewritten in Portuguese, limited to what the app can do without HR system connectors (HRIS, ATS, payroll, calendars), and extended with privacy and review guidance for personal data. The original slash commands and connector setup are not included.

## Document, spreadsheet, slide, PDF, design and skill-creator skills (Anthropic, Apache License 2.0)

The skills "Design Visual" (`design_visual`), "Documentos Formais" (`formal_document`), "Roteiro de Apresentações" (`presentation_outline`), "Montador de Planilhas" (`spreadsheet_builder`) and "Criador e Avaliador de Skills" (`skill_creator`) in `src/config/agents.js` draw on the ideas of the skills in [anthropics/skills](https://github.com/anthropics/skills) in the `skills/` folder: `canvas-design`, `docx`, `pptx`, `xlsx`, `pdf` and `skill-creator`. The folders `canvas-design`, `docx`, `pptx`, `xlsx`, `pdf` and `skill-creator` each carry a `LICENSE.txt` with the Apache License, Version 2.0, copyright Anthropic. The full text is in [LICENSES/Apache-2.0.txt](LICENSES/Apache-2.0.txt).

The app's texts were written for this app, in Portuguese, from the app's own capabilities. They do not copy the upstream files. They describe what the app does (text and code in the chat, the Canvas, and the user's own editor), and they do not claim to create or edit .docx, .pptx, .xlsx or .pdf files. Changes are listed in CHANGELOG.md.

The skill "Formal documents" also takes a working method (staged drafting of long documents and a reader check) from the `doc-coauthoring` skill in the same repository. That folder has no LICENSE file, so no upstream text was reused from it; only the method was adapted.

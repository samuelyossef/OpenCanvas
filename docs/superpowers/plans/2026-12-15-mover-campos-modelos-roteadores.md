# Move credential fields to Default text model — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the Gemini and OpenRouter keys in the Models and routers section, immediately below Default text model.

**Architecture:** Reuse the `ApiKeyField` and `OpenRouterField` components without changing their logic or persistence. Remove the global rendering of these components in `SettingsView` and compose them inside `ModelsRoutersPanel`, preserving the requested order and the other preferences.

**Tech Stack:** React 18, JSX, Vite 5, Tailwind CSS 4

**Spec:** `docs/superpowers/specs/2026-12-15-mover-campos-modelos-roteadores-design.md`

## Global Constraints

- Do not change the API services, the key storage or the model selection behavior.
- Preserve validation, saving, status messages, `localStorage` persistence and the current visual styles.
- Do not change the Default image model and Decisions API sections.
- Place the forms just below the Default text model selector and before Default image model.

## Review Focus

- Empty Gemini key: the missing-key warning must keep showing when there is also no OpenRouter key.
- Empty OpenRouter key on save: it must say that chat and Canvas use Gemini.
- Filled OpenRouter key on save: it must say that chat and Canvas use OpenRouter.
- Filled Gemini key: it must stay masked and persist when Save is clicked.
- Selecting Models and routers: both forms must appear together and in the correct order.

---

## File structure

- Modify: `src/components/SettingsView.jsx` — remove the global rendering of the key forms.
- Modify: `src/components/ModelsRoutersPanel.jsx` — import and render the forms in the correct place.
- Keep without functional changes: `src/components/ApiKeyField.jsx` — still responsible for key input, validation and persistence.

### Task 1: Place the forms in Default text model

**Files:**
- Modify: `src/components/SettingsView.jsx:1-2,94-98`
- Modify: `src/components/ModelsRoutersPanel.jsx:1-2,24-50`
- Test: build check and inspection of the served HTML

**Interfaces:**
- Consumes: `ApiKeyField(): JSX.Element` and `OpenRouterField(): JSX.Element` from `src/components/ApiKeyField.jsx`.
- Produces: `ModelsRoutersPanel(): JSX.Element` containing the two forms directly after the text model selector.

- [ ] **Step 1: Record the current failure condition**

Run in the project directory:

```bash
npm run build
```

Record the current result. This project has no automated test suite; the build and the inspection of the served HTML are the available executable checks.

- [ ] **Step 2: Remove the forms from the global top of Settings**

In `src/components/SettingsView.jsx`:

- Remove the import `import { ApiKeyField, OpenRouterField } from "./ApiKeyField";`.
- Remove the `<ApiKeyField />` and `<OpenRouterField />` calls that sit immediately before the main settings container.

**Interfaces:**
- Produces: `SettingsView` with no direct rendering of `ApiKeyField` or `OpenRouterField`.

- [ ] **Step 3: Render the forms in the models panel**

In `src/components/ModelsRoutersPanel.jsx`:

- Add `import { ApiKeyField, OpenRouterField } from "./ApiKeyField";`.
- After the `<select>` element that controls `chatModel`, and before the block that starts **Default image model**, render:

```jsx
<div className="border-b border-neutral-100 pb-5 pt-2">
  <ApiKeyField />
  <OpenRouterField />
</div>
```

- Keep the selector's position and the other sections exactly as described in the design.

**Interfaces:**
- Consumes: `ApiKeyField(): JSX.Element` and `OpenRouterField(): JSX.Element`.
- Produces: `ModelsRoutersPanel` with the two forms inside the visual Default text model section.

- [ ] **Step 4: Run the build**

Run: `npm run build`

Expected: exit code `0`, production bundle generated in `dist/` without compilation or import errors.

- [ ] **Step 5: Check the position in the browser**

Open `http://127.0.0.1:5173`, open **Settings** and select **Models and routers**. Confirm:

1. **Gemini API key** appears directly below the **Default text model** selector.
2. **OpenRouter (optional)** appears below Gemini.
3. Neither field appears at the global top of Settings.
4. **Default image model** remains below the fields.
5. Saving, validating and clearing the keys produces the same status messages as before.

- [ ] **Step 6: Commit**

Because this directory is not a Git repository, record the absence of a Git commit and do not initialize a repository without an explicit request. The changed and verified files are:

```text
src/components/SettingsView.jsx
src/components/ModelsRoutersPanel.jsx
docs/superpowers/specs/2026-12-15-mover-campos-modelos-roteadores-design.md
docs/superpowers/plans/2026-12-15-mover-campos-modelos-roteadores.md
```

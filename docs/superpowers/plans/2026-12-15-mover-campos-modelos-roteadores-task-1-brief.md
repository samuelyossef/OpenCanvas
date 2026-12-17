# Task 1 brief — Place the forms in Default text model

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

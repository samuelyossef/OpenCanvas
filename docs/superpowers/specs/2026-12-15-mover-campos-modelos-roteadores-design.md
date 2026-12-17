# Design: move credential fields to Default text model

**Date:** 2026-12-15

## Goal

Move the **Gemini API key** and **OpenRouter (optional)** fields from the global top of the Settings screen into the **Models and routers** section, placed visually next to **Default text model**.

## Scope

- Remove the two forms from the top of `SettingsView`.
- Render the existing `ApiKeyField` and `OpenRouterField` components in the `ModelsRoutersPanel`.
- Place the forms just below the **Default text model** selector, before the **Default image model** section.
- Preserve the current behavior: validation, saving, status messages, `localStorage` persistence and visual styles.

## Approaches considered

1. **Move the existing components into the models panel** — chosen because it keeps the current logic and avoids duplication.
2. **Recreate the fields inside the panel** — rejected because it duplicates the credential logic.
3. **Show the fields in a modal or separate panel** — rejected because it would go against the requested placement.

## Out of scope

- Changing the API services, how keys are stored or the model selection behavior.
- Redesigning the forms or changing the Settings page beyond removing the fields from the top.
- Changing the **Default image model** and **Decisions API** sections.

## Acceptance criteria

- The fields no longer appear at the global top of Settings.
- When **Models and routers** is opened, both appear just below **Default text model**.
- Gemini, OpenRouter and the OpenRouter model keep working and saving as before.
- The application builds without errors.

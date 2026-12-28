# Security policy

## Supported versions

Only the latest version on the `main` branch receives fixes.

## Reporting a vulnerability

Please **do not** open a public issue for security problems.

Instead, use GitHub's private vulnerability reporting on this repository (**Security > Report a vulnerability**). Include:

- a description of the problem and its impact;
- steps to reproduce, or a proof of concept;
- the commit or version you tested.

You should get an acknowledgement within a few days. Fixes are released on `main`, and the report is credited unless you ask otherwise.

## Scope notes

- The published app runs in the browser. Each user supplies their own Gemini or OpenRouter key, which is kept in `localStorage` and sent only to the provider's API.
- The optional local server (`server/`) listens on `127.0.0.1` only, accepts only local same-origin requests, keeps keys in memory and never writes them to disk. It stores task text and app results in a local SQLite file, unencrypted.
- Reports about a user's own key being exposed by their own device or browser are out of scope, but suggestions are welcome.

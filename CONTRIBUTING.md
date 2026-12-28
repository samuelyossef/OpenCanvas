# Contributing to espaço.branco

Thanks for your interest! This is an open source project, and small, focused contributions are the easiest to review.

## Getting started

1. Fork the repository and clone your fork.
2. Install dependencies with `npm ci` and `npm ci --prefix server` (Node.js 22.22.3 or higher).
3. Run `npm run dev` and open `http://localhost:5173`.

Before you open a pull request, make sure these pass locally:

```bash
npm run lint
npm test
npm run build
```

The [architecture guide](./docs/ARCHITECTURE.md) explains where each kind of logic lives.

## Guidelines

- **Keep PRs small.** One theme per PR (a bug fix, a refactor, a docs change). Large mixed PRs are hard to review.
- **Do not change behavior silently.** If a change affects what users see or how the app calls an API, say so in the PR description.
- **Add or update tests** for logic in `src/lib`, `src/services` and `src/config`. Tests are `*.test.js` files next to the code.
- **Never commit secrets.** API keys are entered by each user in the app and stored in `localStorage`. Do not add keys, tokens or `.env` files, even as examples. Test fixtures should use obviously fake values.
- **Keep the three languages in sync.** New interface text goes in `src/i18n/en.js`, `pt.js` and `es.js`. Missing keys fall back to English, so check all three files by hand.

## Commit and PR style

- Use short, imperative commit messages, for example `Fix Canvas export on Safari`.
- Describe what changed and why in the PR. Link related issues.
- Open PRs as drafts while they are in progress.
- Add a line under `## [Unreleased]` in [CHANGELOG.md](./CHANGELOG.md) for each user-visible change. Maintainers move these lines into a version when they release (see [docs/RELEASING.md](./docs/RELEASING.md)).

## Reporting bugs and ideas

Open an issue with the steps to reproduce, what you expected, and what happened. Do not include your API key or personal documents in screenshots or logs.

## Code of conduct

Be respectful and constructive. Assume good intent, and focus feedback on the code.

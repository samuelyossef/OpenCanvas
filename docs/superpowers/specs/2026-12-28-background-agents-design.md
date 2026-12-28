# Background agents on a local server

## Intent
Give a task, close the tab, and the agent continues. It pauses before writing to a connected app and resumes after the person answers.

## Constraints
- Runs on each user's computer. The published site does not change.
- Bring your own keys: browser localStorage, sent in headers, kept in server memory only.
- Approval only for writes.

## Approaches
1. **Local Node server with Deep Agents JS (chosen).** Pause and resume come from LangGraph checkpoints.
2. Hand-written agent loop: no new dependencies, but pause, resume and subagents would be ours to maintain.
3. Paperclip as a dependency: a whole platform, far beyond the request.

LangSmith Managed Agents (hosted, needs an account) and LangSmith Engine (paid per use) were not used.

## Design
- `server/` listens on 127.0.0.1:4317, serves `dist/`, `/api/composio` and `/api/agent`. Own package.json, so native SQLite stays out of the Vercel build.
- Tools: `app_search`; `app_read` (only tools Composio marks read-only and whose name reads like a read); `app_write` (always pauses). `COMPOSIO_*` tools are refused.
- A write is recorded before it runs. An interrupted one is not repeated.
- One task runs at a time. Limit of 40 model calls. LangSmith tracing off. Composio Instant accounts off.
- Restart: unfinished tasks become `interrupted` until the person clicks Continue.

## In the chat
There is no separate screen. A message goes to the agent when it names a connected app, has no attachment, search, research or image mode, apps are on, and the local server answers. The answer's card shows steps, approval and controls. The last 10 messages go along as context.

## Checked before building
On Windows with Node 24: the SQLite checkpointer installs without a compiler, a paused run resumes in another process, and a subagent's write also pauses.

## Not included
Schedules, agent web search, multiple roles, monthly budget, editable skills, sync.

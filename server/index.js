// Local server for background agents: `npm run local`. Listens on this computer only.
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { createApp } from "./app.js";
import { createRunner } from "./runner.js";
import { createTaskApi } from "./taskApi.js";
import { createTaskStore } from "./taskStore.js";

// Task content never goes to LangSmith, even if the shell has these variables set.
process.env.LANGSMITH_TRACING = "false";
process.env.LANGCHAIN_TRACING_V2 = "false";

const port = Number(process.env.PORT) || 4317;
const dataDir = process.env.ESPACO_DATA_DIR || join(homedir(), ".espaco-branco");
mkdirSync(dataDir, { recursive: true });

const store = createTaskStore(join(dataDir, "tasks.db"));
store.interruptUnfinished();
const runner = createRunner({ store, checkpointer: SqliteSaver.fromConnString(join(dataDir, "checkpoints.db")) });
const server = createApp({
  handleTasks: createTaskApi({ store, runner }),
  distDir: fileURLToPath(new URL("../dist", import.meta.url)),
});

server.on("error", (error) => {
  console.error(error.code === "EADDRINUSE" ? `A porta ${port} já está em uso.` : `Erro no servidor: ${error.code}`);
  process.exit(1);
});
server.listen(port, "127.0.0.1", () => console.log(`espaço.branco em http://localhost:${port} (dados em ${dataDir})`));

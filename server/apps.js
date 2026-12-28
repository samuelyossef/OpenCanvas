// The Composio calls the agent uses. `instant: false` keeps paid Instant accounts off.
import { Composio } from "@composio/core";

export function createApps({ apiKey, userId }) {
  if (!apiKey || !userId) return null;
  const composio = new Composio({ apiKey });
  let session = null;
  const open = () => (session ??= composio.create(userId, { instant: false }));
  return {
    async search(query, toolkit) {
      const result = await (await open()).search({ query, toolkits: toolkit ? [toolkit] : undefined });
      return { results: result?.results || [], toolSchemas: result?.toolSchemas };
    },
    async tags(slug) {
      return (await composio.tools.getRawComposioToolBySlug(slug))?.tags;
    },
    async execute(slug, args) {
      return (await open()).execute(slug, args);
    },
  };
}

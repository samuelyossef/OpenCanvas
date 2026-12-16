import { openRouterError } from "./openrouterError";

/**
 * Decisions client - unified interface for decisions API
 * Works with OpenRouter or Gemini depending on configuration
 */
export const decisionsClient = {
  /**
   * Evaluate a decision request
   * @param {Object} params
   * @param {string} params.state - The state to evaluate (text, JSON, etc.)
   * @param {Array} params.questions - Array of questions to ask
   * @param {AbortSignal} [params.signal] - Abort signal for cancellation
   * @returns {Promise<{values: any, confidence: number, margin: number, model: string}>}
   */
  evaluateDecisions: async ({ state, questions, signal }) => {
    try {
      // Check if we have OpenRouter configured
      const openRouterKey = process.env.NEXT_PUBLIC_OPENROUTER_API_KEY;
      if (openRouterKey) {
        // Use OpenRouter for decisions
        const response = await fetch("https://openrouter.ai/api/v1/decisions", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${openRouterKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            state,
            questions,
            // Add other parameters as needed
          }),
          signal,
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw openRouterError(`OpenRouter error: ${errorData.error || "Unknown error"}`);
        }

        const data = await response.json();
        return {
          values: data.values,
          confidence: data.confidence || 1,
          margin: data.margin || 0,
          model: data.model || "openrouter",
        };
      } else {
        // Fallback to Gemini for decisions
        return await callGeminiDecisionsAPI({ state, questions, signal });
      }
    } catch (err) {
      throw openRouterError(`Decision evaluation failed: ${err.message}`);
    }
  },
};
/**
 * Cria o erro lançado pelos clientes do OpenRouter.
 * Uso: throw openRouterError("mensagem")
 */
export function openRouterError(message) {
  const error = new Error(message);
  error.name = "OpenRouterError";
  return error;
}

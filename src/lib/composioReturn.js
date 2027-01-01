// Volta da autorização do Composio. O app manda esta URL como callbackUrl; quando a pessoa termina de
// autorizar, o Composio devolve a aba para ela com o parâmetro abaixo, e o app abre Configurações > Apps.
const RETURN_PARAM = "composio_return";
const TOOLKIT_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** Returns the page URL with the return marker for `toolkit` (the app slug). */
export function buildComposioCallbackUrl(href, toolkit) {
  const url = new URL(href);
  url.searchParams.set(RETURN_PARAM, toolkit);
  return url.toString();
}

/** Returns the app slug when the page was opened by a return from Composio, otherwise null. */
export function readComposioReturn(href) {
  try {
    const value = new URL(href).searchParams.get(RETURN_PARAM);
    return value && TOOLKIT_PATTERN.test(value) ? value : null;
  } catch {
    return null;
  }
}

/** Returns the page URL without the return marker, so a reload does not show the message again. */
export function stripComposioReturn(href) {
  const url = new URL(href);
  url.searchParams.delete(RETURN_PARAM);
  return url.toString();
}

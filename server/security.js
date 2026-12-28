// The server only listens on 127.0.0.1, but any page open in the browser can still reach that
// address. These checks stop other sites (and DNS rebinding) from driving the agent.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
export const CLIENT_HEADER = "x-agent-client";

function hostName(value) {
  try {
    return new URL(`http://${value}`).hostname;
  } catch {
    return "";
  }
}

/** `needsClientHeader` is on for the agent API: a custom header forces a preflight that other sites fail. */
export function isAllowedRequest(headers, { needsClientHeader = false } = {}) {
  const host = String(headers.host || "");
  if (!LOCAL_HOSTS.has(hostName(host))) return false;
  if (headers["sec-fetch-site"] === "cross-site") return false;
  const origin = headers.origin;
  if (origin) {
    try {
      if (new URL(origin).host !== host) return false;
    } catch {
      return false;
    }
  }
  return needsClientHeader ? headers[CLIENT_HEADER] === "1" : true;
}

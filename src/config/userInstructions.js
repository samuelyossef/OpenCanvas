// User custom instructions: permanent rules (e.g., "Always call me Sam at the start of every reply").
// Ficam só no localStorage do navegador e entram como instrução de sistema nas chamadas de modelo.
export const USER_INSTRUCTIONS_MAX_LENGTH = 2000;

const KEYS = {
  text: "espaco-branco:user-instructions",
  enabled: "espaco-branco:user-instructions-enabled",
};

function read(key, fallback) {
  try {
    const v = window.localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    /* armazenamento indisponível (modo privado, por exemplo) */
  }
}

export function getUserInstructions() {
  return read(KEYS.text, "");
}

export function setUserInstructions(text) {
  write(KEYS.text, String(text ?? "").slice(0, USER_INSTRUCTIONS_MAX_LENGTH));
}

export function isUserInstructionsEnabled() {
  return read(KEYS.enabled, "true") !== "false";
}

export function setUserInstructionsEnabled(on) {
  write(KEYS.enabled, on ? "true" : "false");
}

/**
 * System part with the user's instructions, or null when they are off or empty.
 * Comes after the app rules: the text cannot override safety or the required output format.
 */
export function buildUserInstructionsPart(
  text = getUserInstructions(),
  enabled = isUserInstructionsEnabled()
) {
  const clean = String(text ?? "").trim().slice(0, USER_INSTRUCTIONS_MAX_LENGTH);
  if (!enabled || !clean) return null;
  return {
    text:
      "Instruções personalizadas do usuário (preferências de estilo, tom e forma de tratamento). " +
      "Siga-as, exceto quando contrariarem regras de segurança, o formato de saída exigido pelo aplicativo " +
      "(como um JSON com schema definido) ou as instruções anteriores deste sistema.\n" +
      clean,
  };
}

/** Appends the user's instructions to the end of a list of system parts. */
export function withUserInstructions(systemParts, part = buildUserInstructionsPart()) {
  return part ? [...systemParts, part] : [...systemParts];
}

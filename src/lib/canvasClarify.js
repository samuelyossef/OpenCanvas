// Regra de esclarecimento do chat do Canvas: pergunta antes de escrever só quando falta um dado essencial.

/** Texto acrescentado ao prompt do modo Canvas. Uma pergunta por vez, sem documento enquanto ela não for respondida. */
export const CANVAS_CLARIFY_RULE =
  'Se o pedido de criar ou alterar o documento não tem um dado essencial que você não pode supor com segurança (por exemplo tamanho, público, formato, período ou destinatário), não escreva o documento: faça uma única pergunta curta em "resposta" e use "documento": null. Não pergunte se o usuário já respondeu, se pediu para você decidir, ou se o pedido já basta para um padrão razoável. Nunca faça mais de uma pergunta por vez.';


const VAGUE_EDIT =
  /^(melhore|melhorar|melhora|ajuste|ajustar|ajusta|revise|revisar|revisa|aprimore|aprimorar|corrija|corrigir|deixe (?:melhor|mais claro|mais bonito))(?:\s+(?:isso|isto|aqui|o texto|este texto|esse texto|tudo|o documento|por favor|pfv|para mim))*\s*[.!?]*$/i;

/**
 * True for an edit request with no target or criterion, such as "Melhore isso.". The app asks what to change
 * before the model writes anything, because a vague request was rewritten without a question.
 */
export function isVagueEdit(text = "") {
  return VAGUE_EDIT.test(String(text).trim());
}

// Regra de esclarecimento do chat do Canvas: pergunta antes de escrever só quando falta um dado essencial.

/** Texto acrescentado ao prompt do modo Canvas. Uma pergunta por vez, sem documento enquanto ela não for respondida. */
export const CANVAS_CLARIFY_RULE =
  'Se o pedido de criar ou alterar o documento não tem um dado essencial que você não pode supor com segurança (por exemplo tamanho, público, formato, período ou destinatário), não escreva o documento: faça uma única pergunta curta em "resposta" e use "documento": null. Não pergunte se o usuário já respondeu, se pediu para você decidir, ou se o pedido já basta para um padrão razoável. Nunca faça mais de uma pergunta por vez.';


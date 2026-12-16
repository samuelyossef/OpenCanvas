# espaço.branco

Ambiente editorial e conversacional construído com React e os modelos Gemini. Interface limpa, roteamento automático entre modelos, Canvas para editar documentos, extração de tabelas e agentes com regras editáveis.

> **Demo open source.** O app não tem chave embutida. Cada pessoa usa a própria chave da API Gemini.

## Recursos

- Chat com roteamento automático de modelos (Decisions API `gemini-decision-1` escolhe o modelo e o formato da resposta).
- Canvas para documentos, com ações rápidas e exportação em Markdown e CSV.
- Extração e visualização de tabelas em Markdown.
- Geração e edição de imagens (família Nano Banana) e leitura em voz alta (TTS).
- Integração opcional com Google Workspace via MCP (Gmail, Drive, Calendar), com aprovação humana antes de qualquer escrita.

## Como obter sua chave

1. Acesse [aistudio.google.com/apikey](https://aistudio.google.com/apikey) e crie uma chave.
2. Abra o app e vá em **Configurações**.
3. Cole a chave no campo **Chave da API Gemini** e clique em **Salvar**.

A chave fica salva somente no `localStorage` do seu navegador. Ela não é enviada a nenhum servidor deste projeto e não entra no código-fonte nem no build.

## OpenRouter (opcional)

Em **Configurações**, cole uma chave de [openrouter.ai/keys](https://openrouter.ai/keys) e escolha o modelo (padrão `openrouter/auto`). Com a chave salva, o chat, o Canvas e as ferramentas MCP usam o OpenRouter; apague a chave para voltar ao Gemini.

- A busca usa o plugin `web` do OpenRouter, cobrado à parte.
- Imagem (Nano Banana), voz e Decisions API continuam exigindo a chave Gemini.
- URL Context e execução de Python não existem pelo OpenRouter.
- A chave fica no `localStorage`; defina um limite de crédito nela.

## Google Workspace (opcional)

1. No Google Cloud, ative as APIs **Drive**, **Gmail**, **Calendar** e **Sheets**.
2. Na tela de consentimento, adicione os escopos `userinfo.email`, `userinfo.profile`, `drive.readonly`, `gmail.readonly`, `gmail.compose` e `calendar.events`, e o seu e-mail como usuário de teste.
3. Crie um cliente OAuth do tipo **Aplicativo da Web** com as origens JavaScript `http://localhost` e `http://localhost:5173` (mais o domínio de produção). Não há URI de redirecionamento.
4. Cole o ID do cliente em **Configurações** e clique em **Entrar com Google**.

Sem o ID do cliente, o app entra em modo demonstração: nada é lido nem criado na sua conta. O acesso expira em cerca de 1 hora; depois disso, entre novamente.

## Rodar localmente

Requisitos: Node.js 18 ou superior.

```bash
git clone https://github.com/SEU-USUARIO/espaco-branco.git
cd espaco-branco
npm install
npm run dev
```

Abra `http://localhost:5173`, cadastre sua chave em **Configurações** e comece a conversar.

Para gerar a versão de produção:

```bash
npm run build
npm run preview
```

## Deploy na Vercel

1. Importe o repositório na Vercel.
2. Use o framework **Vite**. Comando de build: `npm run build`. Pasta de saída: `dist`.
3. Não é preciso definir variáveis de ambiente. Cada usuário informa a própria chave no app.

## Estrutura

```
src/
  App.jsx                 componente raiz e fluxos de envio e edição
  main.jsx                ponto de entrada
  config/
    constants.js          modelos, regras editoriais, ações rápidas
    apiKey.js             leitura e gravação da chave do usuário
  services/
    gemini.js             chamadas à API Gemini (Decisions, texto, TTS, imagem)
  mcp/
    googleMcp.js          ferramentas MCP do Google Workspace
  lib/
    utils.js              formatação, arquivos, roteamento de modelo, tabelas
    notifications.jsx     toasts e áudio sintetizado
  components/             composer, mensagens, Canvas, configurações
```

## Segurança

- Chaves de API não ficam no código. O arquivo `.env.example` existe só como referência, sem valores.
- As chamadas usam o header `x-goog-api-key`, e não `?key=` na URL, para a chave não aparecer em logs de acesso.
- Ações de escrita no Google Workspace (criar rascunho de e-mail, criar evento) exigem confirmação, salvo se você ativar a aprovação automática nas Configurações.

## Licença

MIT. Veja [LICENSE](./LICENSE).

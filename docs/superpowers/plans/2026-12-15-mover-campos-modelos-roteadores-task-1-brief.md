# Task 1 brief — Posicionar os formulários em Modelo de texto padrão

**Files:**
- Modify: `src/components/SettingsView.jsx:1-2,94-98`
- Modify: `src/components/ModelsRoutersPanel.jsx:1-2,24-50`
- Test: verificação de build e inspeção do HTML servido

**Interfaces:**
- Consumes: `ApiKeyField(): JSX.Element` e `OpenRouterField(): JSX.Element` de `src/components/ApiKeyField.jsx`.
- Produces: `ModelsRoutersPanel(): JSX.Element` contendo os dois formulários diretamente após o seletor de modelo de texto.

- [ ] **Step 1: Registrar a condição de falha atual**

Executar no diretório do projeto:

```bash
npm run build
```

Registrar o resultado atual. Este projeto não possui suíte de testes automatizados; o build e a inspeção do HTML servido serão as verificações executáveis disponíveis.

- [ ] **Step 2: Remover os formulários do topo global de Configurações**

Em `src/components/SettingsView.jsx`:

- Remover o import `import { ApiKeyField, OpenRouterField } from "./ApiKeyField";`.
- Remover as chamadas `<ApiKeyField />` e `<OpenRouterField />` que ficam imediatamente antes do contêiner principal das configurações.

**Interfaces:**
- Produces: `SettingsView` sem nenhuma renderização direta de `ApiKeyField` ou `OpenRouterField`.

- [ ] **Step 3: Renderizar os formulários no painel de modelos**

Em `src/components/ModelsRoutersPanel.jsx`:

- Adicionar `import { ApiKeyField, OpenRouterField } from "./ApiKeyField";`.
- Após o elemento `<select>` que controla `chatModel`, e antes do bloco que inicia **Modelo de imagem padrão**, renderizar:

```jsx
<div className="border-b border-neutral-100 pb-5 pt-2">
  <ApiKeyField />
  <OpenRouterField />
</div>
```

- Preservar a posição do seletor e as demais seções exatamente como descritas no design.

**Interfaces:**
- Consumes: `ApiKeyField(): JSX.Element` e `OpenRouterField(): JSX.Element`.
- Produces: `ModelsRoutersPanel` com os dois formulários dentro da seção visual de Modelo de texto padrão.

- [ ] **Step 4: Executar o build**

Run: `npm run build`

Expected: exit code `0`, bundle de produção gerado em `dist/` sem erros de compilação ou imports.

- [ ] **Step 5: Verificar a posição no navegador**

Acessar `http://127.0.0.1:5173`, abrir **Configurações** e selecionar **Modelos e roteadores**. Confirmar:

1. **Chave da API Gemini** aparece diretamente abaixo do seletor **Modelo de texto padrão**.
2. **OpenRouter (opcional)** aparece abaixo de Gemini.
3. Nenhum dos dois campos aparece no topo global de Configurações.
4. **Modelo de imagem padrão** continua abaixo dos campos.
5. Salvar, validar e limpar as chaves produz as mesmas mensagens de status anteriores.

- [ ] **Step 6: Commit**

Como este diretório não é um repositório Git, registrar a ausência de commit Git e não inicializar um repositório sem solicitação explícita. Os arquivos alterados e verificados são:

```text
src/components/SettingsView.jsx
src/components/ModelsRoutersPanel.jsx
docs/superpowers/specs/2026-12-15-mover-campos-modelos-roteadores-design.md
docs/superpowers/plans/2026-12-15-mover-campos-modelos-roteadores.md
```

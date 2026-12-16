# Design: mover campos de credenciais para Modelo de texto padrão

**Data:** 2026-12-15

## Objetivo

Mover os campos **Chave da API Gemini** e **OpenRouter (opcional)** do topo global da tela de Configurações para a seção **Modelos e roteadores**, vinculados visualmente a **Modelo de texto padrão**.

## Escopo

- Remover os dois formulários do topo de `SettingsView`.
- Renderizar os componentes existentes `ApiKeyField` e `OpenRouterField` no painel `ModelsRoutersPanel`.
- Posicionar os formulários logo abaixo do seletor **Modelo de texto padrão**, antes da seção **Modelo de imagem padrão**.
- Preservar o comportamento atual: validação, salvamento, mensagens de status, persistência em `localStorage` e estilos visuais.

## Abordagens consideradas

1. **Mover os componentes existentes para o painel de modelos** — escolhido por preservar a lógica atual e evitar duplicação.
2. **Recriar os campos dentro do painel** — rejeitado por duplicar a lógica de credenciais.
3. **Exibir os campos em modal ou painel separado** — rejeitado porque contrariaria o posicionamento solicitado.

## Fora do escopo

- Alterar os serviços de API, o armazenamento das chaves ou o comportamento de seleção de modelos.
- Redesenhar os formulários ou modificar a página de Configurações além da remoção dos campos do topo.
- Alterar as seções **Modelo de imagem padrão** e **Decisions API**.

## Critérios de aceite

- Os campos não aparecem mais no topo global de Configurações.
- Ao abrir **Modelos e roteadores**, ambos aparecem logo abaixo de **Modelo de texto padrão**.
- Gemini, OpenRouter e o modelo do OpenRouter continuam funcionando e salvando como antes.
- A aplicação compila sem erros.

# Instruções para agentes de IA

- Leia o [README](README.md) para identificar os repositórios de origem, as rotas públicas e o estado da hospedagem. Use o [guia de implantação](deploy/README.md) em tarefas da VPS.
- Edite `site/` para mudanças no portal e o repositório de cada aplicativo para ajustes de funcionalidade. A Brincadeira dos Números, a Roda de Perguntas, o RP Jogo de Imóveis, o Truco Paulista e a Treta em Família são as exceções: o código fica em `apps/brincadeira-dos-numeros/`, `apps/roda-de-perguntas/`, `apps/rp-jogo-de-imoveis/`, `apps/truco-paulista/` e `apps/treta-em-familia/` deste repositório (rode `python3 -m unittest test_server` em cada pasta). Preserve as rotas, os assets e as APIs que já têm consumidores.
- O portal sincroniza a branch `main` a cada minuto. As versões dos aplicativos seguem GitHub → VPS da Hostinger → `noriahworks.tech` e são publicadas pela VPS quando a linha de `deploy/PUBLICAR` muda na `main` (o timer executa `deploy/stage.sh`). A rota pública depende do Compose adicional mantido em `deploy/compose.live.override.yaml`.
- Mantenha chaves, tokens e senhas fora do Git e preserve a visibilidade de cada repositório. Sirva somente os arquivos necessários às rotas públicas.
- Verifique as rotas e a revisão publicada após mudanças. Preserve o volume de partidas do Santa Bruma e teste a retomada se alterar o serviço do jogo.

- Ao criar ou revisar perguntas da Roda, use o agente [editor-auditor](.codex/agents/editor-auditor.toml) para revisar clareza, alternativas, explicações e dificuldade antes de publicar.

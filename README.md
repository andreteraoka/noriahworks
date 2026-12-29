# Noriahworks

A [Noriahworks](https://noriahworks.tech/) desenvolve software, jogos independentes e projetos de informação e treinamento. Este repositório contém o portal institucional e sua configuração de hospedagem. O código de cada aplicativo fica no próprio repositório.

## Projetos

| Projeto | O que faz | Repositório e origem | Endereço na Noriahworks |
| --- | --- | --- | --- |
| **Santa Bruma — Decisões** | Jogo de estratégia política com campanhas, rodadas e partidas salvas. | [`santa-bruma`](https://github.com/andreteraoka/santa-bruma) · A VPS publica a branch `claude/eager-lovelace-ky5w7t` com Python 3.12 e `web_campaign.py`. | [`/santa-bruma/decisoes`](https://noriahworks.tech/santa-bruma/decisoes) |
| **Nova Vida** | Jogo narrativo para celular: julgar almas em 30 segundos e mandá-las para casas do céu ou do inferno, com moedas, vagas e um mistério em 14 relatos. Estático, salva no `localStorage`. | [`nova-vida`](https://github.com/andreteraoka/nova-vida) · `./ferramentas/montar.sh` gera `dist/nova-vida/`, copiado para `site/nova-vida/` deste repositório. | [`/nova-vida/`](https://noriahworks.tech/nova-vida/) |
| **Engenharia Livre** | Ferramentas de cálculo e estudos de engenharia estrutural no navegador. | [`engenharia-livre`](https://github.com/andreteraoka/engenharia-livre) · O `dist/` está dentro de `engenharia-livre-source.zip`, com HTML, CSS, módulos JavaScript e materiais de referência. | [`/engenharia-livre/`](https://noriahworks.tech/engenharia-livre/) |
| **Radar de IFs** | Ranking e fichas de instituições financeiras com dados públicos do IF.data do Banco Central. | [`dados-bcb-radar-ifs`](https://github.com/andreteraoka/dados-bcb-radar-ifs) · A branch `main` contém `dist/` com páginas, módulos e dados em JSON, além de `scripts/`. | [`/radar-ifs/`](https://noriahworks.tech/radar-ifs/) |
| **Brincadeira dos Números** | Jogo de cartelas para família: cartela tradicional de 75 números no celular, sorteio na tela do organizador (telão), marcação automática, até 11 cartelas. Sem apostas. | Neste repositório, em [`apps/brincadeira-dos-numeros`](apps/brincadeira-dos-numeros/README.md) · Python 3.12 sem dependências (`server.py`). O `stage.sh` exporta a última revisão da pasta na `main`. | [`/brincadeira-dos-numeros/`](https://noriahworks.tech/brincadeira-dos-numeros/) |
| **Roda de Perguntas** | Quiz da família: 15 perguntas por partida, de 10 temas (300 no banco, com explicação de cada resposta), filtro para até 12 anos e sorteio que evita repetir perguntas já vistas. Pergunta no telão, resposta no celular. | Neste repositório, em [`apps/roda-de-perguntas`](apps/roda-de-perguntas/README.md) · Python 3.12 sem dependências (`server.py`). O `stage.sh` exporta a última revisão da pasta na `main`. | [`/roda-de-perguntas/`](https://noriahworks.tech/roda-de-perguntas/) |
| **RP Jogo de Imóveis** | Jogo de compra e venda de bairros de São José do Rio Preto para 2 a 6 pessoas: dados, aluguel, melhorias, negociação entre jogadores e notícias que valorizam ou desvalorizam bairros. Tabuleiro no telão, cada um joga no celular; a partida tem número fixo de rodadas e ninguém é eliminado. Bairros e notícias ficam em `cidade/rio-preto.json`, que pode ser revisado pela API da OpenAI com `gerar_cidade.py`. | Neste repositório, em [`apps/rp-jogo-de-imoveis`](apps/rp-jogo-de-imoveis/README.md) · Python 3.12 sem dependências (`server.py`). O `stage.sh` exporta a última revisão da pasta na `main`. | [`/rp-jogo-de-imoveis/`](https://noriahworks.tech/rp-jogo-de-imoveis/) |
| **Truco Paulista** | Truco de quatro lugares, em duplas, com robôs que blefam ou com amigos, cada um no próprio celular. Onze personagens com expressões, vozes, música e sinais para o parceiro. | Neste repositório, em [`apps/truco-paulista`](apps/truco-paulista/README.md) · Python 3.12 sem dependências (`server.py`). O `stage.sh` exporta a última revisão da pasta na `main`. | [`/truco-paulista/`](https://noriahworks.tech/truco-paulista/) |
| **Treta em Família** | Jogo de cartas de cor e número para 2 a 6 lugares, com robôs ou com amigos, cada um no próprio celular. Boleto, chinelada e visita surpresa; dezoito personagens com expressões e vozes. | Neste repositório, em [`apps/treta-em-familia`](apps/treta-em-familia/README.md) · Python 3.12 sem dependências (`server.py`). O `stage.sh` exporta a última revisão da pasta na `main`. | [`/treta-em-familia/`](https://noriahworks.tech/treta-em-familia/) |

### Hospedagem

A VPS da Hostinger serve o portal e os aplicativos por HTTPS. O Caddy público envia HSTS e cabeçalhos básicos de segurança e esconde o cabeçalho `Server`. O Caddy público recebe o tráfego de `noriahworks.tech` e encaminha as rotas dos projetos para o gateway interno do Docker Compose `noriahworks-apps`. O Engenharia Livre e o Radar são estáticos. O Santa Bruma, a Brincadeira dos Números, a Roda de Perguntas, o RP Jogo de Imóveis, o Truco Paulista e a Treta em Família executam serviços Python na rede interna e guardam partidas e salas em volumes persistentes (`santa_bruma_saves`, `brincadeira_salas`, `roda_salas`, `rp_imoveis_salas`, `truco_salas` e `treta_salas`).

## Estrutura deste repositório

| Caminho | Função |
| --- | --- |
| `site/index.html` e `site/style.css` | Portal e estilos compartilhados. A home usa caminhos absolutos para as rotas públicas e não usa `/assets/` nem `/web/`, que o Caddy encaminha ao Santa Bruma. |
| `site/{santa-bruma,engenharia-livre,radar-ifs}/index.html` | Páginas de apresentação usadas na configuração anterior. O Caddy encaminha essas rotas aos aplicativos na VPS. |
| `apps/brincadeira-dos-numeros/`, `apps/roda-de-perguntas/`, `apps/rp-jogo-de-imoveis/`, `apps/truco-paulista/` e `apps/treta-em-familia/` | Código da Brincadeira dos Números, da Roda de Perguntas, do RP Jogo de Imóveis, do Truco Paulista e da Treta em Família (servidor, páginas, conteúdo e testes). São os aplicativos mantidos neste repositório. |
| `compose.yaml` | Configuração base do portal. Inclui Caddy, HTTPS e sincronização do conteúdo. |
| `deploy/compose.stage.yaml` e `deploy/apps.caddy` | Configuração do gateway dos aplicativos e do serviço Python. |
| `deploy/compose.live.override.yaml` | Conecta o Caddy público à rede interna e encaminha as rotas dos aplicativos. |
| `deploy/stage.sh` e `deploy/promote.sh` | Atualização dos aplicativos na VPS e aplicação da configuração pública. O `promote.sh` reaplica o Caddy público quando `compose.live.override.yaml` muda. |
| `deploy/PUBLICAR`, `deploy/autodeploy.sh` e `deploy/install-autodeploy.sh` | Pedido de publicação e timer da VPS que executa o `stage.sh` quando o pedido muda. |
| `Dockerfile` e `Caddyfile` | Imagem estática do portal para execução independente. |
| `AGENTS.md` | Instruções para agentes de IA. |

## Fluxo de publicação

**GitHub → VPS da Hostinger → noriahworks.tech**

- **Portal.** Atualize `site/` neste repositório. O sincronizador da VPS consulta `main` a cada minuto e aplica a revisão após validar o `index.html`.
- **Aplicativos.** Envie as alterações ao repositório correspondente (a Brincadeira dos Números, a Roda de Perguntas, o RP Jogo de Imóveis, o Truco Paulista e a Treta em Família ficam em `apps/` deste repositório). Depois da validação de código, troque a linha de `deploy/PUBLICAR` na `main`. A VPS detecta o pedido em até 2 minutos e executa `deploy/stage.sh` (veja "Publicação automática" no [guia de implantação](deploy/README.md)). O script registra os commits, preserva o volume do Santa Bruma e testa as rotas internas após a atualização.
- **Infraestrutura.** Alterações de roteamento precisam da configuração base e do arquivo adicional de produção. Consulte o [guia de implantação](deploy/README.md) antes de reimplantar o portal pelo Docker Manager.

Para novos projetos, documente o repositório, a branch de publicação, a rota, o comando de build ou de início e os dados que precisam persistir. Verifique também os caminhos de assets e APIs antes de publicar sob um prefixo.

A implantação validou a retomada de uma partida nova do Santa Bruma após reiniciar o serviço. Partidas anteriores gravadas no Render exigem transferência separada.

## Estado dos aplicativos e próximos passos

Levantamento de 30/11/2026, com as rotas públicas respondendo e sem rolagem lateral em 390 px.

| Aplicativo | Estado verificado | Próximo passo |
| --- | --- | --- |
| **Santa Bruma — Decisões** | Versão 0.4.0 em `/api/versao`: seis países, salas multiplayer (até 5 ativas), login e ranking, com as rotas `/api/conta`, `/api/salas` e `/api/ranking`. A branch padrão do repositório (`codex/ondas-interface-narrativa`) é outra linha de desenvolvimento e não é a publicada. | Criar na VPS uma rotina que apague saves antigos e limitar `POST /api/decisoes/new` por IP, conforme `docs/DEPLOY_HANDOFF.md`. Depois, jogar uma partida completa pela interface, que ainda não foi verificada. A transferência dos saves do Render segue pendente. |
| **Engenharia Livre** | O repositório guarda somente `engenharia-livre-source.zip`. Os 38 testes de `engine.test.mjs` e `space-frame.test.mjs` passam. O cabeçalho mostra "0.1", e o `book-v1.md` descreve a v1.0. | Definir se o `dist/` passa a ser versionado descompactado, para que as alterações tenham diff. Depois, alinhar a versão exibida. |
| **Brincadeira dos Números** | Versão 1.0.0 no ar desde 07/12/2026 (`/brincadeira-dos-numeros/api/versao`). Rodada completa testada em produção: entrada, liberação, sorteio, avisos de ganhadores e empate no azarão. | Jogar uma rodada com celulares reais e a tela do organizador numa TV. |
| **Roda de Perguntas** | Versão 1.0.0 no ar desde 07/12/2026 (`/roda-de-perguntas/api/versao`). Partida completa de 15 perguntas testada em produção, com o botão Encerrar para a partida e a sala; 14 testes em `test_server.py`. | Jogar uma partida com celulares reais e a TV. Revisar as perguntas de Atualidades a cada ano. |
| **RP Jogo de Imóveis** | Versão 1.0.0 pronta para publicar. Partida testada localmente com o organizador jogando e dois celulares (compra, aluguel, notícias, negociação e encerramento); 20 testes em `test_server.py`. | Depois da publicação, conferir `/rp-jogo-de-imoveis/api/versao` e jogar com celulares reais. Revisar descrições e notícias de `cidade/rio-preto.json` com alguém de Rio Preto, se quiser com `gerar_cidade.py`. |
| **Truco Paulista** | Versão 1.4.1: onze personagens, 792 falas, menos truco e contador de cartas mais fortes sobre as que você ainda não viu; robôs com temperamentos distintos e memória de blefes e corridas, que poupam cartas quando o parceiro já ganha a rodada, não blefam contra carta vencedora já aberta, vozes mais ágeis, quatro modas de viola e baralho em preto e vermelho. Testada com dois aparelhos simulados; 33 testes em `test_server.py`. | Jogar com celulares reais, com som ligado no iPhone e no Android. |
| **Treta em Família** | Versão 1.2.0 pronta para publicar: 18 personagens com sete estilos de jogo, 908 falas, mesa de 2 a 6 lugares, cartas que servem separadas na mão, tela ajustada ao Galaxy S23 FE e vídeo narrado das regras. Quem sai ou cai retoma o mesmo lugar. Partidas testadas localmente com aparelhos simulados e robôs; 37 testes em `test_server.py`. | Depois da publicação, conferir `/treta-em-familia/api/versao` e jogar com celulares reais, com som ligado. |
| **Radar de IFs** | Data-base mais recente: 2026-06. `scripts/audit-calculations.mjs` passa. A ficha (`/radar-ifs/instituicao`) pede `market.json`, que não existe em `dist/`. O painel de cotações informa que a série está indisponível. | Gerar `market.json` com as cotações trimestrais e a fonte, ou retirar a requisição. Atualizar os dados quando o IF.data publicar a data-base 2026-09. |

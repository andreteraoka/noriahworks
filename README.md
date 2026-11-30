# Noriahworks

A [Noriahworks](https://noriahworks.tech/) desenvolve software, jogos independentes e projetos de informação e treinamento. Este repositório contém o portal institucional e sua configuração de hospedagem. O código de cada aplicativo fica no próprio repositório.

## Projetos

| Projeto | O que faz | Repositório e origem | Endereço na Noriahworks |
| --- | --- | --- | --- |
| **Santa Bruma — Decisões** | Jogo de estratégia política com campanhas, rodadas e partidas salvas. | [`santa-bruma`](https://github.com/andreteraoka/santa-bruma) · O `render.yaml` da branch `claude/inspiring-faraday-hrc6m6` descreve o modo Decisões com Python 3.12 e `web_campaign.py`. Confira a revisão publicada antes de migrar. | [`/santa-bruma/`](https://noriahworks.tech/santa-bruma/) |
| **Engenharia Livre** | Ferramentas de cálculo e estudos de engenharia estrutural no navegador. | [`engenharia-livre`](https://github.com/andreteraoka/engenharia-livre) · O `dist/` está dentro de `engenharia-livre-source.zip`, com HTML, CSS, módulos JavaScript e materiais de referência. | [`/engenharia-livre/`](https://noriahworks.tech/engenharia-livre/) |
| **Radar de IFs** | Ranking e fichas de instituições financeiras com dados públicos do IF.data do Banco Central. | [`dados-bcb-radar-ifs`](https://github.com/andreteraoka/dados-bcb-radar-ifs) · A branch `main` contém `dist/` com páginas, módulos e dados em JSON, além de `scripts/`. | [`/radar-ifs/`](https://noriahworks.tech/radar-ifs/) |

### Estado da hospedagem

A página inicial e as três páginas de apresentação acima são servidas pela VPS da Hostinger. Os botões ainda abrem o [Santa Bruma no Render](https://santa-bruma.onrender.com/decisoes), o [Engenharia Livre em concilia-brasil.com](https://concilia-brasil.com/) e o [Radar de IFs no Sites](https://dados-bcb-radar-ifs.aceticzebu4.chatgpt.site/). A migração dos aplicativos e a troca desses destinos estão pendentes.

## Estrutura deste repositório

| Caminho | Função |
| --- | --- |
| `site/index.html` e `site/style.css` | Página inicial e estilos compartilhados. |
| `site/{santa-bruma,engenharia-livre,radar-ifs}/index.html` | Páginas de apresentação e botões para os aplicativos. |
| `compose.yaml` | Configuração implantada pelo Docker Manager da Hostinger. Inclui Caddy e sincronização do portal. |
| `Dockerfile` e `Caddyfile` | Imagem com uma cópia estática do portal, para execução independente. A VPS usa o Caddy configurado dentro de `compose.yaml`. |
| `AGENTS.md` | Instruções de trabalho para agentes de IA. |

## Publicação na Hostinger

**Fluxo adotado para o portal e previsto para cada aplicativo e projeto novo:** código e revisões no GitHub → publicação na VPS da Hostinger → acesso por HTTPS em `noriahworks.tech`.

O serviço `sync` consulta a branch `main` deste repositório a cada minuto. Prepara a revisão em um diretório próprio e troca o ponteiro usado pelo Caddy após validar o `site/index.html`. O Caddy usa `/git/release/site` como raiz e redireciona `www` ao domínio principal. Alterações de HTML e CSS entram automaticamente. Alterações de `compose.yaml` precisam ser aplicadas no Docker Manager.

### Migração dos aplicativos

A [configuração de teste](deploy/README.md) explica como preparar os três aplicativos localmente na VPS, validar as rotas e promover as versões no Caddy.

1. Conecte a VPS aos três repositórios privados. Use uma chave de deploy de leitura para cada repositório e mantenha as chaves privadas na VPS. [Instruções da Hostinger](https://www.hostinger.com/support/how-to-deploy-from-private-github-repository-on-hostinger-docker-manager/)
2. Sirva o `dist/` do Engenharia Livre e do Radar pelo Caddy nas rotas da tabela. No Engenharia Livre, extraia e publique só o conteúdo necessário para a execução no navegador. No Radar, publique os módulos e os JSONs junto com o HTML e valide as fichas com consulta por instituição e período. Preserve os scripts de atualização e as fontes públicas dos dados.
3. Execute o Santa Bruma em um contêiner Python na rede interna da VPS. Use `SANTA_BRUMA_SAVE_DIR` em um volume persistente, verifique se há partidas a importar e preserve os dados de jogo. Ajuste a entrada `/decisoes` e as URLs absolutas de API, CSS, scripts e imagens para o prefixo `/santa-bruma/`. Exponha pelo Caddy apenas as rotas necessárias ao jogo.
4. Teste as versões na VPS antes de trocar o acesso público. No Santa Bruma, inicie uma partida de teste e confirme que ela pode ser retomada após reinício. No Engenharia Livre, abra um estudo e execute um cálculo. No Radar, carregue o ranking, abra uma ficha e confira os dados em uma amostra. Registre a revisão testada de cada projeto.
5. Atualize os botões ou as rotas do portal para as versões na Hostinger depois dos testes. Mantenha a revisão anterior disponível para reversão e atualize o estado da hospedagem neste README.

Para novos projetos, documente o repositório e a branch de publicação, a rota pública, o comando de build ou de início e os dados que precisam persistir. O mesmo domínio atende a aplicações estáticas e a serviços executados na VPS.

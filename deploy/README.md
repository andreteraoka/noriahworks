# Implantação dos aplicativos na VPS

A configuração neste diretório prepara os aplicativos em uma porta local da VPS, antes da troca das rotas públicas. O portal em produção é gerenciado separadamente pelo `compose.yaml` na raiz.

## Origem das versões

| Aplicativo | Repositório | Entrada usada |
| --- | --- | --- |
| Engenharia Livre | `andreteraoka/engenharia-livre` | `engenharia-livre-source.zip`, com `dist/` |
| Radar de IFs | `andreteraoka/dados-bcb-radar-ifs` | `dist/` da branch `main` |
| Brincadeira dos Números | este repositório | `apps/brincadeira-dos-numeros/`, exportada da última revisão que alterou a pasta |
| Roda de Perguntas | este repositório | `apps/roda-de-perguntas/`, exportada da última revisão que alterou a pasta |
| RP Jogo de Imóveis | este repositório | `apps/rp-jogo-de-imoveis/`, exportada da última revisão que alterou a pasta (sem `test_server.py`, `gerar_cidade.py`, `gerar_imagens.py`, `gerar_construcoes.py` e `simular.py`) |
| Truco Paulista | este repositório | `apps/truco-paulista/`, exportada da última revisão que alterou a pasta (sem `test_server.py`, `gerar_imagens.py` e `gerar_sons.py`) |
| Treta em Família | este repositório | `apps/treta-em-familia/`, exportada da última revisão que alterou a pasta (sem `test_server.py`, `gerar_imagens.py` e `gerar_sons.py`) |
| Santa Bruma — Decisões | `andreteraoka/santa-bruma` | `web_campaign.py` da revisão a migrar. A VPS publica `claude/eager-lovelace-ky5w7t` (0.10.1); o blueprint do Render ainda aponta para `claude/inspiring-faraday-hrc6m6`. |

Use checkouts Git na VPS. Dê à VPS acesso de leitura a cada repositório privado com uma chave de deploy própria, a partir do GitHub. Mantenha as chaves e os checkouts fora dos diretórios de arquivos públicos. Confirme as revisões de origem antes de publicar. Para Santa Bruma, prefira um checkout separado para cada revisão implantada.

## Preparar e testar na VPS

Com as três chaves específicas em `/root/.ssh/noriahworks-deploy/`, execute `bash deploy/stage.sh` neste checkout. O script identifica o GitHub pela chave pública oficial, baixa as revisões, prepara os estáticos, sobe o ambiente interno e testa as rotas. Os arquivos de teste ficam em `/srv/noriahworks/staging`. Ao final, o script remove checkouts e releases de revisões anteriores, preservando as revisões publicadas, qualquer caminho montado por um contêiner em execução e os volumes do Docker. Se o Docker não responder, a limpeza é cancelada sem afetar a publicação. O Santa Bruma é exportado como pasta comum, marcada com `.revisao-publicada`: o espelho Git dele só existe enquanto uma revisão nova é baixada e é apagado na limpeza, para a VPS não guardar duas cópias do jogo (cerca de 1,3 GB). Quando a revisão já está em disco, o script só consulta a branch com `git ls-remote`.

Para executar manualmente, ajuste os caminhos aos checkouts existentes na VPS. Os valores de ambiente abaixo são caminhos locais.

```sh
export NORIAH_RELEASES=/srv/noriahworks/releases
export NORIAH_SANTA_SOURCE=/srv/noriahworks/repos/santa-bruma

python3 deploy/prepare_static.py \
  --engenharia /srv/noriahworks/repos/engenharia-livre \
  --radar /srv/noriahworks/repos/dados-bcb-radar-ifs \
  --releases "$NORIAH_RELEASES"

docker compose -p noriahworks-apps -f deploy/compose.stage.yaml config --quiet
docker compose -p noriahworks-apps -f deploy/compose.stage.yaml up -d

curl --fail http://127.0.0.1:18080/engenharia-livre/
curl --fail http://127.0.0.1:18080/radar-ifs/
curl --fail 'http://127.0.0.1:18080/radar-ifs/instituicao?id=C0084686'
curl --fail http://127.0.0.1:18080/santa-bruma/decisoes
curl --fail http://127.0.0.1:18080/api/versao
```

O preparo exporta apenas versões commitadas. Valida os arquivos essenciais antes de trocar, de forma atômica, o link `current`. A configuração de teste atende somente no endereço local da VPS. Para validar no navegador, abra a porta local por um túnel SSH na sessão autorizada e use `http://localhost:18080/` com as rotas de cada projeto.

Confirme um cálculo no Engenharia Livre e a consulta de uma ficha no Radar. No Santa Bruma, teste criar uma partida, salvar, reiniciar o serviço e retomar a partida. Antes da migração pública, verifique se há saves na hospedagem anterior e como recuperá-los. O volume `santa_bruma_saves` mantém as partidas mesmo quando o contêiner é substituído.

## Publicação automática

A VPS verifica a branch `main` deste repositório a cada 2 minutos pelo timer systemd `noriahworks-autodeploy`. Quando a primeira linha de `deploy/PUBLICAR` muda, ela executa `deploy/stage.sh` a partir do checkout de controle em `/srv/noriahworks/control`. Para publicar novas versões dos aplicativos, envie as alterações ao repositório do aplicativo e depois troque a linha de `deploy/PUBLICAR` na `main`, por exemplo `2026-12-01-1 radar: data-base 2026-09`.

A instalação é feita uma vez, como root, no terminal da VPS:

```sh
curl -fsSL https://raw.githubusercontent.com/andreteraoka/noriahworks/main/deploy/install-autodeploy.sh | bash
```

Depois da publicação, `/engenharia-livre/versao.json`, `/radar-ifs/versao.json` e `/api/versao` (Santa Bruma) mostram o commit no ar. O registro fica em `/var/log/noriahworks-autodeploy.log`, e o último resultado em `/srv/noriahworks/state/ultimo-resultado`. Um pedido com falha não é repetido. Para tentar de novo, use uma linha nova em `deploy/PUBLICAR`. O mecanismo não usa chaves novas: aproveita as chaves de leitura em `/root/.ssh/noriahworks-deploy/` e mantém o projeto Compose `noriahworks-apps` com o mesmo volume de partidas. Como o checkout de controle segue a `main`, alterações em `deploy/` chegam à VPS na verificação seguinte.

Quando `compose.live.override.yaml` difere da cópia aplicada (`/srv/noriahworks/state/override-aplicado.yaml`), o timer executa também `deploy/promote.sh` depois do `stage.sh`. O script valida o Caddyfile num contêiner descartável, grava em `/srv/noriahworks/state/override-anterior.json` o comando do Caddy em execução, recria só o Caddy público e testa as rotas HTTPS. Se algo falhar, volta ao comando anterior. O `stage.sh` recria o gateway interno quando `apps.caddy` ou `Caddyfile.stage` mudam, porque os arquivos montados no contêiner não acompanham o checkout. As salas da Brincadeira dos Números, da Roda de Perguntas, do RP Jogo de Imóveis, do Truco Paulista e da Treta em Família ficam nos volumes `brincadeira_salas`, `roda_salas`, `rp_imoveis_salas`, `truco_salas` e `treta_salas` e duram 12 horas sem uso.

## Publicar no domínio após a validação

Na VPS, execute `bash deploy/promote.sh` a partir do checkout deste repositório. O script cria uma partida de teste e verifica se ela pode ser retomada após reiniciar o contêiner do Santa Bruma. Em seguida, guarda uma cópia do Compose ativo e aplica `compose.live.override.yaml` ao serviço do Caddy público. Se um teste HTTPS falhar, tenta restaurar a configuração anterior a partir do Compose original.

O Caddy público encaminha as rotas dos projetos ao gateway interno do Compose `noriahworks-apps` e continua servindo a home pelo sincronizador do portal. Os certificados permanecem no volume existente. As rotas de compatibilidade `/web/*`, `/assets/*` e os endpoints de API declarados no Caddy ficam vinculados ao Santa Bruma até que o jogo suporte um prefixo nativo.

O teste de persistência cobre partidas novas no volume da VPS. A transferência de partidas do Render é uma operação separada e depende dos arquivos salvos na hospedagem de origem.

Atualize os aplicativos executando `bash deploy/stage.sh` novamente. O script busca as revisões do GitHub e mantém o volume de saves. Para reaplicar o Caddy público pelo terminal, use `bash deploy/promote.sh`. A configuração adicional precisa acompanhar eventuais reimplantações do projeto do portal pelo Docker Manager.

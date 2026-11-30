# Implantação dos aplicativos na VPS

A configuração neste diretório prepara os três aplicativos em uma porta local da VPS, antes da troca das rotas públicas. O portal em produção é gerenciado separadamente pelo `compose.yaml` na raiz.

## Origem das versões

| Aplicativo | Repositório | Entrada usada |
| --- | --- | --- |
| Engenharia Livre | `andreteraoka/engenharia-livre` | `engenharia-livre-source.zip`, com `dist/` |
| Radar de IFs | `andreteraoka/dados-bcb-radar-ifs` | `dist/` da branch `main` |
| Santa Bruma — Decisões | `andreteraoka/santa-bruma` | `web_campaign.py` da revisão a migrar. O blueprint do Render aponta para `claude/inspiring-faraday-hrc6m6`. |

Use checkouts Git na VPS. Dê à VPS acesso de leitura a cada repositório privado com uma chave de deploy própria, a partir do GitHub. Mantenha as chaves e os checkouts fora dos diretórios de arquivos públicos. Confirme as revisões de origem antes de publicar. Para Santa Bruma, prefira um checkout separado para cada revisão implantada.

## Preparar e testar na VPS

Com as três chaves específicas em `/root/.ssh/noriahworks-deploy/`, execute `bash deploy/stage.sh` neste checkout. O script identifica o GitHub pela chave pública oficial, baixa as revisões, prepara os estáticos, sobe o ambiente interno e testa as rotas. Os arquivos de teste ficam em `/srv/noriahworks/staging`.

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

## Publicar no domínio após a validação

Na VPS, execute `bash deploy/promote.sh` a partir do checkout deste repositório. O script cria uma partida de teste e verifica se ela pode ser retomada após reiniciar o contêiner do Santa Bruma. Em seguida, guarda uma cópia do Compose ativo e aplica `compose.live.override.yaml` ao serviço do Caddy público. Se um teste HTTPS falhar, tenta restaurar a configuração anterior a partir do Compose original.

O Caddy público encaminha as rotas dos três projetos ao gateway interno do Compose `noriahworks-apps` e continua servindo a home pelo sincronizador do portal. Os certificados permanecem no volume existente. As rotas de compatibilidade `/web/*`, `/assets/*` e os endpoints de API declarados no Caddy ficam vinculados ao Santa Bruma até que o jogo suporte um prefixo nativo.

O teste de persistência cobre partidas novas no volume da VPS. A transferência de partidas do Render é uma operação separada e depende dos arquivos salvos na hospedagem de origem.

Atualize os três aplicativos executando `bash deploy/stage.sh` novamente. O script busca as revisões do GitHub e mantém o volume de saves. Para reaplicar o Caddy público pelo terminal, use `bash deploy/promote.sh`. A configuração adicional precisa acompanhar eventuais reimplantações do projeto do portal pelo Docker Manager.

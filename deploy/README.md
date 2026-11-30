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

## Promover após a validação

1. Guarde uma cópia da configuração em execução do portal. Conecte seu contêiner Caddy à rede externa `noriahworks-apps` criada pela implantação de teste, mantendo a rede existente. Monte `apps.caddy` em `/etc/caddy/apps.caddy` e o mesmo diretório `NORIAH_RELEASES` em `/srv/noriah-apps`, ambos somente leitura. Em hosts com SELinux, use rotulagem compartilhada `z` para os caminhos que também são montados pelo projeto de teste.
2. Dentro do bloco `noriahworks.tech`, importe `/etc/caddy/apps.caddy`. Coloque a raiz e o `file_server` do portal em um bloco `handle` sem condição. Mantenha o redirecionamento existente de `www` e os volumes dos certificados.
3. Verifique que as rotas do Engenharia Livre, Radar e Santa Bruma respondem por HTTPS no domínio e que a home continua funcionando. As rotas de compatibilidade `/web/*`, `/assets/*` e os prefixos de API declarados em `apps.caddy` pertencem ao Santa Bruma até que o jogo suporte um prefixo nativo.
4. Só após os testes, registre as revisões publicadas e atualize o status no README principal. Restaure a configuração anterior do portal se a validação falhar.

Atualize os estáticos repetindo o preparo com as novas revisões do GitHub. Para atualizar o jogo, teste outra revisão, aponte `NORIAH_SANTA_SOURCE` para o checkout validado e reaplique o serviço mantendo o volume de saves. Esta configuração estabelece o fluxo de implantação manual. A ativação das rotas em produção e a automação ainda dependem de acesso à VPS.

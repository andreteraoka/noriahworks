#!/usr/bin/env bash
# Publicação automática dos aplicativos na VPS.
#
# Executado pelo timer systemd "noriahworks-autodeploy" a cada 2 minutos. Atualiza o
# checkout de controle a partir da branch main do GitHub e, quando o conteúdo de
# deploy/PUBLICAR muda, executa deploy/stage.sh. O stage.sh baixa os aplicativos com as
# chaves de leitura já instaladas na VPS e preserva o volume de partidas do Santa Bruma.
#
# Para publicar: altere a linha de deploy/PUBLICAR na main. Registro em
# /var/log/noriahworks-autodeploy.log e estado em /srv/noriahworks/state/.

# Todo o corpo fica numa função para o bash ler o arquivo inteiro antes de executar,
# já que o git pode substituir este arquivo durante a atualização do checkout.
main() {
  set -euo pipefail
  local control state log request applied
  control=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
  state=/srv/noriahworks/state
  log=/var/log/noriahworks-autodeploy.log
  install -d -m 0755 "$state"

  exec 9>"$state/autodeploy.lock"
  flock -n 9 || exit 0

  if ! git -C "$control" fetch --quiet --depth=1 origin main 2>>"$log"; then
    printf '%s falha ao consultar o GitHub\n' "$(date -Is)" >>"$log"
    exit 0
  fi
  if [ "$(git -C "$control" rev-parse HEAD)" != "$(git -C "$control" rev-parse FETCH_HEAD)" ]; then
    # Guarda o arquivo adicional que está no ar antes de atualizar o checkout, para o
    # promote.sh detectar mudanças de rota e conseguir voltar atrás.
    if [ ! -f "$state/override-aplicado.yaml" ] && [ -f "$control/deploy/compose.live.override.yaml" ]; then
      install -m 0644 "$control/deploy/compose.live.override.yaml" "$state/override-aplicado.yaml"
    fi
    git -C "$control" reset --quiet --hard FETCH_HEAD
    printf '%s checkout de controle em %s\n' "$(date -Is)" "$(git -C "$control" rev-parse --short HEAD)" >>"$log"
  fi

  request=$(head -n 1 "$control/deploy/PUBLICAR" 2>/dev/null || true)
  applied=$(cat "$state/ultimo-pedido" 2>/dev/null || true)
  if [ -z "$request" ] || [ "$request" = "$applied" ]; then
    exit 0
  fi

  # Registra o pedido antes de executar para não repetir uma falha a cada 2 minutos.
  printf '%s\n' "$request" >"$state/ultimo-pedido"
  printf '\n%s publicando: %s\n' "$(date -Is)" "$request" >>"$log"
  # Depois do stage.sh, aplica as rotas públicas somente se compose.live.override.yaml mudou.
  if bash "$control/deploy/stage.sh" >>"$log" 2>&1 \
    && { cmp -s "$state/override-aplicado.yaml" "$control/deploy/compose.live.override.yaml" \
      || bash "$control/deploy/promote.sh" >>"$log" 2>&1; }; then
    printf '%s OK %s\n' "$(date -Is)" "$request" | tee "$state/ultimo-resultado" >>"$log"
  else
    printf '%s FALHA %s\n' "$(date -Is)" "$request" | tee "$state/ultimo-resultado" >>"$log"
  fi
}

main "$@"

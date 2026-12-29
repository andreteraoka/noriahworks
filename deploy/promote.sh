#!/usr/bin/env bash
set -euo pipefail

project_root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
override="$project_root/deploy/compose.live.override.yaml"
mapfile -t containers < <(docker ps --quiet --filter label=com.docker.compose.project=noriahworks --filter label=com.docker.compose.service=portal)
if [ "${#containers[@]}" -ne 1 ]; then
  printf 'Não foi encontrado exatamente um Caddy em execução no projeto noriahworks.\n' >&2
  exit 1
fi

container="${containers[0]}"
workdir=$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' "$container")
config_files=$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.config_files" }}' "$container")
base="${config_files%%,*}"
if [ ! -d "$workdir" ] || [ ! -f "$base" ]; then
  printf 'O Compose ativo do portal não foi localizado.\n' >&2
  exit 1
fi
state=/srv/noriahworks/state
# Cópia do arquivo adicional que está no ar (detecta mudanças) e configuração de volta.
applied="$state/override-aplicado.yaml"
rollback="$state/override-anterior.json"
# Arquivo adicional aplicado a partir de outro checkout deste repositório, ou a
# configuração de volta gravada por este script: trata como ativo.
active_override=${config_files#"$base",}
if [ "$active_override" != "$config_files" ] \
  && { [ "${active_override##*/deploy/}" = compose.live.override.yaml ] || [ "$active_override" = "$rollback" ]; }; then
  config_files="$base,$override"
fi
if [ "$config_files" != "$base" ] && [ "$config_files" != "$base,$override" ]; then
  printf 'O portal já usa uma configuração adicional. Revise os arquivos antes da troca.\n' >&2
  exit 1
fi

base_compose=(docker compose --project-directory "$workdir" -p noriahworks -f "$base")
live_compose=("${base_compose[@]}" -f "$override")
"${live_compose[@]}" config --quiet

public_routes=('/' '/style.css' '/engenharia-livre/' '/engenharia-livre/app.mjs' '/radar-ifs/' '/radar-ifs/ranking-data.json' '/radar-ifs/instituicao?id=C0084686' '/santa-bruma/decisoes' '/web/decisoes.js' '/api/versao' '/brincadeira-dos-numeros/' '/brincadeira-dos-numeros/api/versao' '/roda-de-perguntas/' '/roda-de-perguntas/api/versao' '/rp-jogo-de-imoveis/' '/rp-jogo-de-imoveis/api/versao' '/truco-paulista/' '/truco-paulista/api/versao' '/treta-em-familia/' '/treta-em-familia/api/versao')
check_live() {
  local route
  for route in "${public_routes[@]}"; do
    curl --fail --silent --show-error --retry 2 --retry-connrefused --max-time 15 \
      --resolve noriahworks.tech:443:127.0.0.1 --output /dev/null "https://noriahworks.tech$route" || return 1
    printf 'OK https://noriahworks.tech%s\n' "$route"
  done
}

# Valida o Caddyfile gerado pelo comando do serviço num contêiner descartável,
# trocando "exec caddy run" por "exec caddy validate".
validate_caddy() {
  local command
  command=$("${live_compose[@]}" config --format json | python3 -c '
import json, sys
command = json.load(sys.stdin)["services"]["portal"]["command"][0]
if "exec caddy run" not in command:
    sys.exit("Comando do portal sem exec caddy run")
print(command.replace("exec caddy run", "exec caddy validate"))
')
  docker run --rm --network none --entrypoint /bin/sh caddy:2-alpine -ec "$command" >/dev/null
}

if [ "$config_files" = "$base,$override" ]; then
  if [ -f "$applied" ] && cmp -s "$applied" "$override"; then
    check_live
    exit
  fi
  # O arquivo adicional mudou (por exemplo, uma rota nova): recria só o Caddy público.
  printf 'Validando %s\n' "$override"
  if ! validate_caddy; then
    printf 'Caddyfile inválido; nada foi alterado.\n' >&2
    exit 1
  fi
  # Configuração de volta: o mesmo arquivo adicional com o comando do Caddy em execução.
  install -d -m 0700 "$state"
  docker inspect --format '{{json .Config.Cmd}}' "$container" | python3 -c '
import json, sys
command = json.load(sys.stdin)
print(json.dumps({
    "services": {"portal": {"networks": ["default", "noriah_apps"], "command": command}},
    "networks": {"noriah_apps": {"name": "noriahworks-apps", "external": True}},
}, indent=2))
' >"$rollback"
  printf 'Reaplicando %s\n' "$override"
  if "${live_compose[@]}" up -d --no-deps --wait --wait-timeout 90 portal && check_live; then
    install -m 0644 "$override" "$applied"
    printf 'OK configuração pública atualizada\n'
    exit
  fi
  printf 'Falha na validação pública. Voltando à configuração anterior.\n' >&2
  "${base_compose[@]}" -f "$rollback" up -d --no-deps --wait --wait-timeout 90 portal
  exit 1
fi

curl --fail --silent --show-error --max-time 15 --resolve noriahworks.tech:443:127.0.0.1 \
  --output /dev/null https://noriahworks.tech/
python3 "$project_root/deploy/verify_santa_save.py"
install -d -m 0700 /srv/noriahworks/backups
backup=$(mktemp /srv/noriahworks/backups/portal-compose.XXXXXX)
cp -- "$base" "$backup"
printf 'Configuração anterior guardada em %s\n' "$backup"

if "${live_compose[@]}" up -d --no-deps --wait --wait-timeout 90 portal && check_live; then
  install -d -m 0700 "$state"
  install -m 0644 "$override" "$applied"
  printf 'OK migração ativa na Hostinger\n'
else
  printf 'Falha na validação pública. Restaurando o serviço anterior.\n' >&2
  "${base_compose[@]}" up -d --no-deps --wait --wait-timeout 90 portal
  exit 1
fi

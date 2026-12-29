#!/usr/bin/env bash
set -euo pipefail
shopt -s inherit_errexit

project_root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
work=/srv/noriahworks/staging
keys=/root/.ssh/noriahworks-deploy
known_hosts="$keys/github-known-hosts"
install -d -m 0755 "$work" "$work/git" "$work/checkouts"

for repo in santa-bruma engenharia-livre dados-bcb-radar-ifs; do
  if [ ! -r "$keys/$repo" ]; then
    printf 'Chave de deploy ausente na VPS: %s\n' "$repo" >&2
    exit 1
  fi
done

# Chave pública Ed25519 do servidor GitHub, publicada na documentação oficial.
printf '%s\n' '[ssh.github.com]:443 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl' > "$known_hosts"
chmod 600 "$known_hosts"

# Aceita uma pasta copiada sem .git quando os arquivos rastreados são idênticos ao commit.
same_content() {
  local mirror=$1 revision=$2 destination=$3 index status
  index=$(mktemp)
  GIT_INDEX_FILE=$index git --git-dir="$mirror" --work-tree="$destination" read-tree "$revision" \
    && GIT_INDEX_FILE=$index git --git-dir="$mirror" --work-tree="$destination" update-index -q --refresh >/dev/null \
    && GIT_INDEX_FILE=$index git --git-dir="$mirror" --work-tree="$destination" diff-files --quiet
  status=$?
  rm -f -- "$index"
  return "$status"
}

checkout() {
  local repo=$1 branch=$2 mirror="$work/git/$1.git" revision destination ssh_command
  if [ ! -f "$mirror/HEAD" ]; then
    git init --quiet --bare "$mirror"
  fi

  printf '\nBuscando %s (%s)...\n' "$repo" "$branch" >&2
  ssh_command="ssh -i $keys/$repo -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$known_hosts -o HostKeyAlgorithms=ssh-ed25519"
  git -C "$mirror" -c core.sshCommand="$ssh_command" fetch --depth=1 --no-tags \
    "ssh://git@ssh.github.com:443/andreteraoka/$repo.git" "refs/heads/$branch"
  revision=$(git -C "$mirror" rev-parse FETCH_HEAD)
  destination="$work/checkouts/$repo/$revision"
  mkdir -p -- "$(dirname -- "$destination")"
  # Mantém os objetos da revisão publicada no espelho durante o git gc da limpeza.
  git -C "$mirror" update-ref refs/heads/publicado "$revision"
  if [ ! -e "$destination" ]; then
    git -C "$mirror" worktree add --quiet --detach "$destination" "$revision"
  fi
  if [ "$(git -C "$destination" rev-parse HEAD 2>/dev/null)" != "$revision" ] \
    && ! same_content "$mirror" "$revision" "$destination"; then
    printf 'Revisão inesperada em %s\n' "$destination" >&2
    exit 1
  fi
  printf '%s\n' "$destination"
}

# Santa Bruma (1,4 GB, quase tudo imagens) é exportado como pasta comum, sem espelho Git.
# O espelho só existe durante a publicação de uma revisão nova e é apagado na limpeza;
# sem ele, a VPS não guarda duas cópias do jogo. ls-remote evita baixar de novo uma
# revisão que já está em disco.
export_santa() {
  local repo=santa-bruma branch=$1 mirror="$work/git/santa-bruma.git" revision destination staging ssh_command url
  url="ssh://git@ssh.github.com:443/andreteraoka/$repo.git"
  ssh_command="ssh -i $keys/$repo -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$known_hosts -o HostKeyAlgorithms=ssh-ed25519"
  printf '\nBuscando %s (%s)...\n' "$repo" "$branch" >&2
  revision=$(GIT_SSH_COMMAND="$ssh_command" git ls-remote "$url" "refs/heads/$branch" | cut -f1)
  if ! [[ $revision =~ ^[0-9a-f]{40}$ ]]; then
    printf 'Branch %s não encontrada em %s\n' "$branch" "$repo" >&2
    exit 1
  fi
  destination="$work/checkouts/$repo/$revision"
  if [ "$(cat -- "$destination/.revisao-publicada" 2>/dev/null)" = "$revision" ]; then
    printf '%s\n' "$destination"
    return
  fi
  if [ ! -f "$mirror/HEAD" ]; then
    git init --quiet --bare "$mirror"
  fi
  # Pasta de uma versão anterior deste script (worktree do espelho): confere e converte.
  if [ -e "$destination" ]; then
    if [ "$(git -C "$destination" rev-parse HEAD 2>/dev/null)" != "$revision" ] \
      && ! { git -C "$mirror" cat-file -e "$revision^{commit}" 2>/dev/null && same_content "$mirror" "$revision" "$destination"; }; then
      printf 'Revisão inesperada em %s\n' "$destination" >&2
      exit 1
    fi
    rm -f -- "$destination/.git"
    printf '%s\n' "$revision" > "$destination/.revisao-publicada"
    printf '%s\n' "$destination"
    return
  fi
  git -C "$mirror" -c core.sshCommand="$ssh_command" fetch --depth=1 --no-tags "$url" "refs/heads/$branch"
  if [ "$(git -C "$mirror" rev-parse FETCH_HEAD)" != "$revision" ]; then
    printf 'A branch %s mudou durante a publicação; tente de novo.\n' "$branch" >&2
    exit 1
  fi
  mkdir -p -- "$work/checkouts/$repo"
  staging=$(mktemp -d "$work/checkouts/$repo/.staging.XXXXXX")
  git -C "$mirror" archive --format=tar "$revision" | tar -x -C "$staging"
  printf '%s\n' "$revision" > "$staging/.revisao-publicada"
  chmod -R a+rX "$staging"
  chmod 0755 "$staging"
  mv -T -- "$staging" "$destination"
  printf '%s\n' "$destination"
}

engineering=$(checkout engenharia-livre main)
radar=$(checkout dados-bcb-radar-ifs main)
export NORIAH_SANTA_SOURCE
NORIAH_SANTA_SOURCE=$(export_santa claude/eager-lovelace-ky5w7t)
export NORIAH_SANTA_REVISION="${NORIAH_SANTA_SOURCE##*/}"
export NORIAH_RELEASES="$work/releases"

# Aplicativos mantidos neste repositório, em apps/ (Brincadeira dos Números, Roda de
# Perguntas, RP Jogo de Imóveis, Truco Paulista e Treta em Família). Exporta a última revisão que alterou cada pasta, sem os testes, para um
# diretório por revisão. Imprime "revisão diretório".
export_app() {
  local app=$1 revision source staging
  revision=$(git -C "$project_root" log -1 --format=%H -- "apps/$app")
  if [ -z "$revision" ]; then
    printf 'Execute a partir de um checkout Git com apps/%s.\n' "$app" >&2
    exit 1
  fi
  source="$work/checkouts/$app/$revision"
  if [ ! -f "$source/server.py" ]; then
    install -d -m 0755 "$work/checkouts/$app"
    rm -rf -- "$source"
    staging=$(mktemp -d "$work/checkouts/$app/.staging.XXXXXX")
    git -C "$project_root" archive "$revision" "apps/$app" | tar -x -C "$staging" --strip-components=2
    rm -f -- "$staging/test_server.py" "$staging/gerar_cidade.py" "$staging/gerar_imagens.py" "$staging/gerar_construcoes.py" "$staging/simular.py" "$staging/gerar_sons.py" "$staging/gerar_video.py"
    rm -rf -- "$staging/video"
    chmod -R a+rX "$staging"
    mv -T "$staging" "$source"
  fi
  printf '%s %s\n' "$revision" "$source"
}

export NORIAH_BRINCADEIRA_REVISION NORIAH_BRINCADEIRA_SOURCE NORIAH_RODA_REVISION NORIAH_RODA_SOURCE
export NORIAH_RPI_REVISION NORIAH_RPI_SOURCE NORIAH_TRUCO_REVISION NORIAH_TRUCO_SOURCE
export NORIAH_TRETA_REVISION NORIAH_TRETA_SOURCE
read -r NORIAH_BRINCADEIRA_REVISION NORIAH_BRINCADEIRA_SOURCE < <(export_app brincadeira-dos-numeros)
[ -n "$NORIAH_BRINCADEIRA_SOURCE" ] || exit 1
printf 'Brincadeira dos Números %s\n' "$NORIAH_BRINCADEIRA_REVISION"
read -r NORIAH_RODA_REVISION NORIAH_RODA_SOURCE < <(export_app roda-de-perguntas)
[ -n "$NORIAH_RODA_SOURCE" ] || exit 1
printf 'Roda de Perguntas %s\n' "$NORIAH_RODA_REVISION"
read -r NORIAH_RPI_REVISION NORIAH_RPI_SOURCE < <(export_app rp-jogo-de-imoveis)
[ -n "$NORIAH_RPI_SOURCE" ] || exit 1
printf 'RP Jogo de Imóveis %s\n' "$NORIAH_RPI_REVISION"
read -r NORIAH_TRUCO_REVISION NORIAH_TRUCO_SOURCE < <(export_app truco-paulista)
[ -n "$NORIAH_TRUCO_SOURCE" ] || exit 1
printf 'Truco Paulista %s\n' "$NORIAH_TRUCO_REVISION"
read -r NORIAH_TRETA_REVISION NORIAH_TRETA_SOURCE < <(export_app treta-em-familia)
[ -n "$NORIAH_TRETA_SOURCE" ] || exit 1
printf 'Treta em Família %s\n' "$NORIAH_TRETA_REVISION"

python3 "$project_root/deploy/prepare_static.py" \
  --engenharia "$engineering" --radar "$radar" --releases "$NORIAH_RELEASES"
printf 'Santa Bruma %s\n' "$NORIAH_SANTA_REVISION"

compose=(docker compose -p noriahworks-apps -f "$project_root/deploy/compose.stage.yaml")
"${compose[@]}" config --quiet
# Valida a configuração do gateway antes de tocar nos contêineres.
docker run --rm --network none \
  -v "$project_root/deploy/Caddyfile.stage:/etc/caddy/Caddyfile:ro,z" \
  -v "$project_root/deploy/apps.caddy:/etc/caddy/apps.caddy:ro,z" \
  caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
if ! "${compose[@]}" up -d --wait --wait-timeout 100; then
  "${compose[@]}" logs --tail 30 >&2
  exit 1
fi

# O gateway monta apps.caddy e Caddyfile.stage como arquivos. O git troca o arquivo no
# checkout e o contêiner continua lendo a versão antiga: recria o gateway se diferirem.
if ! "${compose[@]}" exec -T gateway cat /etc/caddy/apps.caddy | cmp -s - "$project_root/deploy/apps.caddy" \
  || ! "${compose[@]}" exec -T gateway cat /etc/caddy/Caddyfile | cmp -s - "$project_root/deploy/Caddyfile.stage"; then
  printf 'Recriando o gateway com a configuração nova\n'
  "${compose[@]}" up -d --no-deps --force-recreate --wait --wait-timeout 60 gateway
fi

for route in '/engenharia-livre/' '/engenharia-livre/app.mjs' '/radar-ifs/' '/radar-ifs/ranking-data.json' '/radar-ifs/instituicao?id=C0084686' '/santa-bruma/decisoes' '/web/decisoes.js' '/api/versao' '/brincadeira-dos-numeros/' '/brincadeira-dos-numeros/app.js' '/brincadeira-dos-numeros/api/versao' '/roda-de-perguntas/' '/roda-de-perguntas/app.js' '/roda-de-perguntas/api/versao' '/rp-jogo-de-imoveis/' '/rp-jogo-de-imoveis/app.js' '/rp-jogo-de-imoveis/api/versao' '/rp-jogo-de-imoveis/personagens/salim-rosto.webp' '/rp-jogo-de-imoveis/lugares/cristo.webp' '/truco-paulista/' '/truco-paulista/app.js' '/truco-paulista/api/versao' '/truco-paulista/capa.webp' '/truco-paulista/sons/musica.mp3' '/treta-em-familia/' '/treta-em-familia/app.js' '/treta-em-familia/api/versao' '/treta-em-familia/capa.webp' '/treta-em-familia/sons/musica.mp3' '/treta-em-familia/regras.mp4'; do
  curl --fail --silent --show-error --retry 3 --retry-connrefused --max-time 15 \
    --output /dev/null "http://127.0.0.1:18080$route"
  printf 'OK %s\n' "$route"
done

# Limpeza depois dos testes: remove checkouts e releases de revisões anteriores.
# Mantém as revisões recém-publicadas e qualquer caminho montado por um contêiner em
# execução. Não toca em volumes do Docker (as partidas do Santa Bruma e as salas da
# Brincadeira dos Números e da Roda de Perguntas ficam intactas).
# Uma falha aqui só gera aviso: a publicação já foi validada.
mounted=

in_use() {
  local path
  path=$(realpath -m -- "$1")
  while IFS= read -r source; do
    [ -n "$source" ] || continue
    source=$(realpath -m -- "$source")
    if [ "$source" = "$path" ] || [ "${source#"$path"/}" != "$source" ]; then
      return 0
    fi
  done <<<"$mounted"
  return 1
}

cleanup() {
  local repo mirror dir release current
  mounted=$(docker ps -q | xargs -r docker inspect --format '{{range .Mounts}}{{.Source}}{{println}}{{end}}' | sed '/^$/d' | sort -u) \
    || { printf 'Docker indisponível; limpeza cancelada.\n' >&2; return 1; }
  printf '\nLimpeza (antes): %s\n' "$(df -h --output=used,avail / | tail -n 1)"
  for dir in "$work/checkouts/santa-bruma"/*/ "$work/checkouts/santa-bruma"/.staging.*/; do
    dir=${dir%/}
    [ -d "$dir" ] || continue
    [ "$dir" != "$NORIAH_SANTA_SOURCE" ] || continue
    if in_use "$dir"; then
      printf 'Mantido (em uso): %s\n' "$dir"
      continue
    fi
    rm -rf -- "$dir"
    printf 'Removido: %s\n' "$dir"
  done
  # O espelho do Santa Bruma só serve para exportar uma revisão nova: a pasta publicada
  # já não depende dele (cerca de 1,3 GB).
  if [ -d "$work/git/santa-bruma.git" ] && [ -f "$NORIAH_SANTA_SOURCE/.revisao-publicada" ]; then
    rm -rf -- "$work/git/santa-bruma.git"
    printf 'Removido: %s\n' "$work/git/santa-bruma.git"
  fi
  for repo in engenharia-livre dados-bcb-radar-ifs; do
    mirror="$work/git/$repo.git"
    for dir in "$work/checkouts/$repo"/*/; do
      dir=${dir%/}
      [ -d "$dir" ] || continue
      case "$dir" in "$engineering" | "$radar") continue ;; esac
      if in_use "$dir"; then
        printf 'Mantido (em uso): %s\n' "$dir"
        continue
      fi
      git -C "$mirror" worktree remove --force "$dir" 2>/dev/null || rm -rf -- "$dir"
      printf 'Removido: %s\n' "$dir"
    done
    git -C "$mirror" worktree prune
    git -C "$mirror" reflog expire --expire=now --all
    git -C "$mirror" gc --quiet --prune=now
  done
  for dir in "$work/checkouts/brincadeira-dos-numeros"/*/ "$work/checkouts/roda-de-perguntas"/*/ "$work/checkouts/rp-jogo-de-imoveis"/*/ "$work/checkouts/truco-paulista"/*/ "$work/checkouts/treta-em-familia"/*/; do
    dir=${dir%/}
    [ -d "$dir" ] || continue
    case "$dir" in "$NORIAH_BRINCADEIRA_SOURCE" | "$NORIAH_RODA_SOURCE" | "$NORIAH_RPI_SOURCE" | "$NORIAH_TRUCO_SOURCE" | "$NORIAH_TRETA_SOURCE") continue ;; esac
    if in_use "$dir"; then
      printf 'Mantido (em uso): %s\n' "$dir"
      continue
    fi
    rm -rf -- "$dir"
    printf 'Removido: %s\n' "$dir"
  done
  current=$(realpath -- "$NORIAH_RELEASES/current")
  for release in "$NORIAH_RELEASES/versions"/*/; do
    release=$(realpath -- "$release")
    [ "$release" != "$current" ] || continue
    in_use "$release" && continue
    rm -rf -- "$release"
    printf 'Removido: %s\n' "$release"
  done
  docker image prune -f >/dev/null
  docker builder prune -f >/dev/null
  printf 'Limpeza (depois): %s\n' "$(df -h --output=used,avail / | tail -n 1)"
}

cleanup || printf 'Aviso: limpeza incompleta; a publicação está válida.\n' >&2

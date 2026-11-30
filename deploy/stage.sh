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
  if [ ! -e "$destination" ]; then
    git -C "$mirror" worktree add --quiet --detach "$destination" "$revision"
  fi
  if [ "$(git -C "$destination" rev-parse HEAD)" != "$revision" ]; then
    printf 'Revisão inesperada em %s\n' "$destination" >&2
    exit 1
  fi
  printf '%s\n' "$destination"
}

engineering=$(checkout engenharia-livre main)
radar=$(checkout dados-bcb-radar-ifs main)
export NORIAH_SANTA_SOURCE
NORIAH_SANTA_SOURCE=$(checkout santa-bruma claude/determined-goldberg-r1rlir)
export NORIAH_SANTA_REVISION="${NORIAH_SANTA_SOURCE##*/}"
export NORIAH_RELEASES="$work/releases"

python3 "$project_root/deploy/prepare_static.py" \
  --engenharia "$engineering" --radar "$radar" --releases "$NORIAH_RELEASES"
printf 'Santa Bruma %s\n' "$NORIAH_SANTA_REVISION"

compose=(docker compose -p noriahworks-apps -f "$project_root/deploy/compose.stage.yaml")
"${compose[@]}" config --quiet
if ! "${compose[@]}" up -d --wait --wait-timeout 100; then
  "${compose[@]}" logs --tail 30 >&2
  exit 1
fi

for route in '/engenharia-livre/' '/engenharia-livre/app.mjs' '/radar-ifs/' '/radar-ifs/ranking-data.json' '/radar-ifs/instituicao?id=C0084686' '/santa-bruma/decisoes' '/web/decisoes.js' '/api/versao'; do
  curl --fail --silent --show-error --retry 3 --retry-connrefused --max-time 15 \
    --output /dev/null "http://127.0.0.1:18080$route"
  printf 'OK %s\n' "$route"
done

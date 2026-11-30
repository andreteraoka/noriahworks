#!/usr/bin/env bash
# Instala a publicação automática dos aplicativos na VPS. Execute uma vez, como root,
# no terminal da VPS:
#
#   curl -fsSL https://raw.githubusercontent.com/andreteraoka/noriahworks/main/deploy/install-autodeploy.sh | bash
#
# Cria o checkout de controle em /srv/noriahworks/control, instala o timer systemd
# e faz uma primeira publicação para validar. Pode ser executado de novo sem efeito colateral.
set -euo pipefail

control=/srv/noriahworks/control
repo=https://github.com/andreteraoka/noriahworks.git

if [ "$(id -u)" -ne 0 ]; then
  echo "Execute como root." >&2
  exit 1
fi
for tool in git docker python3 curl flock systemctl; do
  command -v "$tool" >/dev/null || { echo "Ferramenta ausente na VPS: $tool" >&2; exit 1; }
done
for key in santa-bruma engenharia-livre dados-bcb-radar-ifs; do
  [ -r "/root/.ssh/noriahworks-deploy/$key" ] || { echo "Chave de leitura ausente: /root/.ssh/noriahworks-deploy/$key" >&2; exit 1; }
done

install -d -m 0755 /srv/noriahworks /srv/noriahworks/state
if [ ! -d "$control/.git" ]; then
  git clone --quiet --depth=1 --branch main "$repo" "$control"
else
  git -C "$control" fetch --quiet --depth=1 origin main
  git -C "$control" reset --quiet --hard FETCH_HEAD
fi
chmod 0755 "$control/deploy/autodeploy.sh"

cat >/etc/systemd/system/noriahworks-autodeploy.service <<EOF
[Unit]
Description=Noriahworks: publica os aplicativos pedidos em deploy/PUBLICAR
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=oneshot
Environment=HOME=/root
ExecStart=/bin/bash $control/deploy/autodeploy.sh
TimeoutStartSec=900
EOF

cat >/etc/systemd/system/noriahworks-autodeploy.timer <<'EOF'
[Unit]
Description=Noriahworks: verifica pedidos de publicação a cada 2 minutos

[Timer]
OnBootSec=2min
OnUnitActiveSec=2min
Persistent=true

[Install]
WantedBy=timers.target
EOF

rm -f /srv/noriahworks/state/ultimo-pedido
systemctl daemon-reload
systemctl enable --now noriahworks-autodeploy.timer >/dev/null

echo "Primeira publicação (pode levar alguns minutos)..."
systemctl start noriahworks-autodeploy.service || true
echo
tail -n 25 /var/log/noriahworks-autodeploy.log 2>/dev/null || true
echo
if grep -q ' OK ' /srv/noriahworks/state/ultimo-resultado 2>/dev/null; then
  echo "PRONTO: publicação automática instalada e testada."
else
  echo "ATENÇÃO: a instalação terminou, mas a primeira publicação não confirmou OK."
  echo "Envie uma foto desta tela para o Claude."
fi

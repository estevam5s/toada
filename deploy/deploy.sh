#!/bin/bash
# Compila no Mac, envia só o Toada (menos de 1 MB) e troca o contêiner na VPS. Rodar de uma cópia fora do HD.
set -euo pipefail; cd "$(dirname "$0")/.."; H="${VPS_HOST:-root@77.216.203.35}"; S=(ssh -i "$HOME/.ssh/nexodesk-vps" -o BatchMode=yes "$H"); V="toada:$(date +%Y%m%d%H%M)"
find . -name '._*' -not -path './web/node_modules/*' -delete; (cd web && [ -d node_modules ] || npm --prefix web ci --no-audit --no-fund); npm --prefix web run build --silent
# a base (Node e ffmpeg) a própria VPS baixa pronta uma vez; do Mac vai só o Toada
COPYFILE_DISABLE=1 tar --no-xattrs -czf - package.json servidor web/dist deploy/leve.Dockerfile | "${S[@]}" "set -e; rm -rf /opt/toada/obra; mkdir -p /opt/toada/obra; cd /opt/toada/obra; tar xzf -; docker build -q -f deploy/leve.Dockerfile -t $V . >/dev/null"
"${S[@]}" bash -s "$V" <<'R'
set -e; V=$1; mkdir -p /opt/toada/dados /opt/toada/musicas; cd /opt/toada
[ -f .env ] || { umask 077; printf 'CIFRA=%s\nAPP_URL=https://toada.77-216-203-35.sslip.io\nRESERVA_GB=2.5\nCACHE_GB=0.7\n' "$(openssl rand -hex 32)" > .env; }
chown 1000:1000 dados musicas; A=$(docker inspect -f '{{.Config.Image}}' toada 2>/dev/null || true); docker tag "${A:-$V}" toada:anterior; docker rm -f toada >/dev/null 2>&1 || true
docker run -d --name toada --restart unless-stopped --env-file .env --network easypanel --read-only --tmpfs /tmp:size=32m --cap-drop ALL --security-opt no-new-privileges --memory 700m --cpus 1.5 --pids-limit 200 --log-opt max-size=5m --log-opt max-file=2 -v /opt/toada/dados:/dados -v /opt/toada/musicas:/musicas -e MUSICAS=/musicas "$V" >/dev/null
for i in $(seq 40); do docker exec toada wget -qO- http://127.0.0.1:4200/healthz >/dev/null 2>&1 && break; sleep 1; done; docker exec toada wget -qO- http://127.0.0.1:4200/healthz; echo
docker images toada --format '{{.Repository}}:{{.Tag}}' | grep -v anterior | sort -r | tail -n +3 | xargs -r docker rmi >/dev/null 2>&1 || true
R
"${S[@]}" 'cat > /etc/easypanel/traefik/config/zz-toada.yaml' < deploy/rota.yaml; echo "no ar: $V"

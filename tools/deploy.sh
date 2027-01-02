#!/usr/bin/env bash
# Kvart — idempotent deploy for Ubuntu 24.04. Run from /opt/kvart:  bash tools/deploy.sh
set -euo pipefail
APP=/opt/kvart
FIRST=kvart.89-208-113-147.sslip.io
cd "$APP"
# one update at a time: the automatic one (tools/update.sh) holds the same lock
if [ -z "${KVART_LOCKED:-}" ]; then
  exec 9>/run/lock/kvart-deploy.lock
  flock -n 9 || { echo "another update is running, waiting for it"; flock 9; }
  export KVART_LOCKED=1
fi
# the owner's domain comes from the admin («Подключения»); it is used only when it already leads to this server
OWN=$(python3 -c "import json;print(json.load(open('.keys.json')).get('DOMAIN',''))" 2>/dev/null || true)
if [ -z "${DOMAIN:-}" ] && [ -n "$OWN" ]; then
  if [ "$(getent ahostsv4 "$OWN" | awk 'NR==1{print $1}')" = "$(getent ahostsv4 "$FIRST" | awk 'NR==1{print $1}')" ]; then DOMAIN=$OWN; else echo "domain $OWN does not lead here yet, keeping $FIRST"; fi
fi
DOMAIN=${DOMAIN:-$FIRST}
mkdir -p reports media
# keep the port chosen on the first run; otherwise take the first free one
PORT=${PORT:-$(grep -hs '^PORT=' .env | cut -d= -f2 || true)}
if [ -z "$PORT" ]; then
  for PORT in $(seq 8113 8199); do ss -ltnH "sport = :$PORT" | grep -q . || break; done
fi
LOG=reports/deploy.log
exec > >(tee "$LOG") 2>&1
echo "== deploy $(date -Is) @ $(git rev-parse --short HEAD)"

need() { dpkg -s "$1" >/dev/null 2>&1 || PKGS="${PKGS:-} $1"; }
for p in python3-venv python3-dev postgresql nginx certbot python3-certbot-nginx build-essential libjpeg-dev; do need "$p"; done
if [ -n "${PKGS:-}" ]; then apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq $PKGS; fi
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y -qq nodejs
fi

# shared counters and caches; the site works without it too, so a failure here stops nothing
if ! ss -ltnH "sport = :6379" | grep -q .; then DEBIAN_FRONTEND=noninteractive apt-get install -y -qq redis-server >/dev/null 2>&1 || echo "redis: not installed, using memory"; fi

# database
sudo -u postgres psql -tAc "select 1 from pg_roles where rolname='kvart'" | grep -q 1 || \
  sudo -u postgres psql -c "create user kvart with password 'kvart_$(openssl rand -hex 6)'" >/dev/null
if [ ! -f .env ]; then
  PW=$(openssl rand -hex 16)
  sudo -u postgres psql -c "alter user kvart with password '$PW'" >/dev/null
  cat > .env <<ENV
DATABASE_URL=postgresql+psycopg://kvart:$PW@localhost/kvart
SITE_URL=https://$DOMAIN
BOT_TOKEN=${BOT_TOKEN:-}
BOT_USERNAME=${BOT_USERNAME:-}
OPENROUTER_API_KEY=${OPENROUTER_API_KEY:-}
AI_MODEL=google/gemini-2.5-flash
ADMIN_TG_IDS=${ADMIN_TG_IDS:-}
ADMIN_CODE=$(openssl rand -hex 8)
PORT=$PORT
ENV
  chmod 600 .env
  echo "created .env"
fi
sed -i "s#^SITE_URL=.*#SITE_URL=https://$DOMAIN#" .env
grep -q '^REDIS_URL=' .env || echo 'REDIS_URL=redis://127.0.0.1:6379/7' >> .env
sudo -u postgres psql -tAc "select 1 from pg_database where datname='kvart'" | grep -q 1 || \
  sudo -u postgres createdb -O kvart kvart

# backend
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install -q --upgrade pip
.venv/bin/pip install -q -r backend/requirements.txt
# tells photos of rooms from the rest; the site works without it, so a failure here stops nothing
.venv/bin/pip install -q 'ai-edge-litert==2.*' || echo "rooms: not installed, photos stay unsorted"
(cd backend && ../.venv/bin/python -m pytest -q tests) || { echo "TESTS FAILED"; exit 1; }
# a copy before the database changes; the first deploy has nothing to copy
if sudo -u postgres psql -d kvart -tAc "select 1 from pg_tables where tablename='listings'" | grep -q 1; then
  (cd backend && ../.venv/bin/python -m app.backup before-deploy) || { echo "BACKUP FAILED: the update is stopped, the site keeps working"; exit 1; }
fi
(cd backend && ../.venv/bin/python -c "from app.scrape import init_db; init_db(); print('db ok')")
# district outlines for the filter map (OpenStreetMap via Nominatim; built once, ~1 min)
(cd backend && timeout 300 ../.venv/bin/python -m app.boundaries 2>&1 | tail -3) || echo "districts: failed (map falls back to bubbles)"
mkdir -p reports && [ -f backend/data/districts.json ] && python3 -c "import json;d=json.load(open('backend/data/districts.json'));print(json.dumps({c:{'features':len(v['features']),'osm':[f['properties']['name'] for f in v['features'] if not f['properties']['approx']],'approx':[f['properties']['name'] for f in v['features'] if f['properties']['approx']]} for c,v in d.items()},ensure_ascii=False,indent=1))" > reports/districts.json || true

# frontend
(cd frontend && npm ci --no-audit --no-fund --loglevel=error && npm run build)
# link previews need an absolute image url
sed -i "s#content=\"/og.jpg\"#content=\"https://$DOMAIN/og.jpg\"#" frontend/dist/index.html

# services
bash -n tools/update.sh
sed "s/__PORT__/$PORT/g" deploy/kvart-api.service > /etc/systemd/system/kvart-api.service
cp deploy/kvart-bot.service deploy/kvart-tick.service deploy/kvart-tick.timer deploy/kvart-full.service deploy/kvart-full.timer deploy/kvart-backup.service deploy/kvart-backup.timer deploy/kvart-update.service deploy/kvart-update.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now kvart-tick.timer kvart-full.timer kvart-backup.timer kvart-update.timer >/dev/null
systemctl enable kvart-api >/dev/null
systemctl restart kvart-api
# waits quietly until the owner adds a token in the admin
systemctl enable kvart-bot >/dev/null
systemctl restart kvart-bot

# nginx + https
sed "s/__DOMAIN__/$DOMAIN/g; s/__PORT__/$PORT/g" deploy/nginx.conf > /etc/nginx/sites-available/kvart
ln -sf /etc/nginx/sites-available/kvart /etc/nginx/sites-enabled/kvart
nginx -t && systemctl reload nginx
if [ ! -d "/etc/letsencrypt/live/$DOMAIN" ]; then
  certbot --nginx -d "$DOMAIN" -n --agree-tos --register-unsafely-without-email --redirect || echo "certbot failed"
else
  certbot install --nginx -d "$DOMAIN" --cert-name "$DOMAIN" -n --redirect >/dev/null 2>&1 || true
fi
if [ "$DOMAIN" != "$FIRST" ] && [ ! -d "/etc/letsencrypt/live/$DOMAIN" ]; then
  echo "no certificate for $DOMAIN yet, going back to $FIRST"
  exec env DOMAIN="$FIRST" bash tools/deploy.sh
fi
if [ "$DOMAIN" != "$FIRST" ]; then
  sed "s/__OLD__/$FIRST/g; s/__DOMAIN__/$DOMAIN/g" deploy/redirect.conf > /etc/nginx/sites-available/kvart-first
  ln -sf /etc/nginx/sites-available/kvart-first /etc/nginx/sites-enabled/kvart-first
  if nginx -t; then systemctl reload nginx; certbot install --nginx -d "$FIRST" --cert-name "$FIRST" -n --redirect >/dev/null 2>&1 || true; else rm -f /etc/nginx/sites-enabled/kvart-first; fi
else
  rm -f /etc/nginx/sites-enabled/kvart-first
fi
nginx -t && systemctl reload nginx

# first data load runs in background (does not block the deploy)
if [ ! -f reports/scrape-full.json ]; then systemctl start --no-block kvart-full.service; echo "first full crawl started"; fi
# photo check for listings not checked yet (cover choice, bad photos hidden) — runs in the background
systemd-run --unit=kvart-photoqa-$(date +%s) --collect --working-directory=/opt/kvart/backend /opt/kvart/.venv/bin/python -m app.scrape photoqa 8000 >/dev/null 2>&1 && echo "photo check started" || true

systemd-run --unit=kvart-texts-$(date +%s) --collect --working-directory=/opt/kvart/backend /opt/kvart/.venv/bin/python -m app.scrape texts >/dev/null 2>&1 && echo "texts, prices and map points are being refreshed" || true

OK=
for _ in $(seq 30); do sleep 1; if curl -fs -o /dev/null "http://127.0.0.1:$PORT/api/meta"; then OK=1; break; fi; done
echo "api: $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$PORT/api/meta)  site: $(curl -s -o /dev/null -w '%{http_code}' https://$DOMAIN/)"
systemctl --no-pager --lines=0 status kvart-api | grep -E 'Active|●' || true
[ -n "$OK" ] || { echo "THE SITE DOES NOT ANSWER after the update"; exit 1; }
git rev-parse HEAD > reports/deployed.txt
echo "$(git rev-parse --short HEAD) $(date '+%Y-%m-%d %H:%M')" > frontend/dist/version.txt     # what is live: /version.txt
echo "== done: https://$DOMAIN  (admin code: ADMIN_CODE in /opt/kvart/.env)"
# push reports to the "reports" branch if the remote accepts pushes (HEAD and working tree are untouched)
(
  export GIT_INDEX_FILE=/tmp/kvart-report-index
  git read-tree HEAD && git add -f reports/*.log reports/*.json 2>/dev/null
  C=$(git -c user.name=server -c user.email=server@kvart commit-tree "$(git write-tree)" -p HEAD -m "server report $(date -Is)")
  GIT_TERMINAL_PROMPT=0 timeout 20 git push -q -f origin "$C:refs/heads/kvart-reports" </dev/null
) >/dev/null 2>&1 && echo "report pushed" || true

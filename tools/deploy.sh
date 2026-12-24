#!/usr/bin/env bash
# Kvart — idempotent deploy for Ubuntu 24.04. Run from /opt/kvart:  bash tools/deploy.sh
set -euo pipefail
APP=/opt/kvart
DOMAIN=${DOMAIN:-kvart.89-208-113-147.sslip.io}
cd "$APP"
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
sudo -u postgres psql -tAc "select 1 from pg_database where datname='kvart'" | grep -q 1 || \
  sudo -u postgres createdb -O kvart kvart

# backend
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install -q --upgrade pip
.venv/bin/pip install -q -r backend/requirements.txt
(cd backend && ../.venv/bin/python -m pytest -q tests) || { echo "TESTS FAILED"; exit 1; }
(cd backend && ../.venv/bin/python -c "from app.scrape import init_db; init_db(); print('db ok')")
# district outlines for the filter map (OpenStreetMap via Nominatim; built once, ~1 min)
(cd backend && timeout 300 ../.venv/bin/python -m app.boundaries 2>&1 | tail -3) || echo "districts: failed (map falls back to bubbles)"
mkdir -p reports && [ -f backend/data/districts.json ] && python3 -c "import json;d=json.load(open('backend/data/districts.json'));print(json.dumps({c:{'features':len(v['features']),'osm':[f['properties']['name'] for f in v['features'] if not f['properties']['approx']],'approx':[f['properties']['name'] for f in v['features'] if f['properties']['approx']]} for c,v in d.items()},ensure_ascii=False,indent=1))" > reports/districts.json || true

# frontend
(cd frontend && npm ci --no-audit --no-fund --loglevel=error && npm run build)
# link previews need an absolute image url
sed -i "s#content=\"/og.jpg\"#content=\"https://$DOMAIN/og.jpg\"#" frontend/dist/index.html

# services
sed "s/__PORT__/$PORT/g" deploy/kvart-api.service > /etc/systemd/system/kvart-api.service
cp deploy/kvart-bot.service deploy/kvart-tick.service deploy/kvart-tick.timer deploy/kvart-full.service deploy/kvart-full.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now kvart-tick.timer kvart-full.timer >/dev/null
systemctl enable kvart-api >/dev/null
systemctl restart kvart-api
if grep -q '^BOT_TOKEN=.' .env; then systemctl enable kvart-bot >/dev/null; systemctl restart kvart-bot; else echo "bot: no token yet, skipped"; fi

# nginx + https
sed "s/__DOMAIN__/$DOMAIN/g; s/__PORT__/$PORT/g" deploy/nginx.conf > /etc/nginx/sites-available/kvart
ln -sf /etc/nginx/sites-available/kvart /etc/nginx/sites-enabled/kvart
nginx -t && systemctl reload nginx
if [ ! -d "/etc/letsencrypt/live/$DOMAIN" ]; then
  certbot --nginx -d "$DOMAIN" -n --agree-tos --register-unsafely-without-email --redirect || echo "certbot failed"
else
  certbot install --nginx -d "$DOMAIN" --cert-name "$DOMAIN" -n --redirect >/dev/null 2>&1 || true
fi
nginx -t && systemctl reload nginx

# first data load runs in background (does not block the deploy)
if [ ! -f reports/scrape-full.json ]; then systemctl start --no-block kvart-full.service; echo "first full crawl started"; fi
# photo check for listings not checked yet (cover choice, bad photos hidden) — runs in the background
systemd-run --unit=kvart-photoqa-$(date +%s) --collect --working-directory=/opt/kvart/backend /opt/kvart/.venv/bin/python -m app.scrape photoqa 8000 >/dev/null 2>&1 && echo "photo check started" || true

systemd-run --unit=kvart-texts-$(date +%s) --collect --working-directory=/opt/kvart/backend /opt/kvart/.venv/bin/python -m app.scrape texts >/dev/null 2>&1 && echo "texts, prices and map points are being refreshed" || true

sleep 2
echo "api: $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$PORT/api/meta)  site: $(curl -s -o /dev/null -w '%{http_code}' https://$DOMAIN/)"
systemctl --no-pager --lines=0 status kvart-api | grep -E 'Active|●' || true
echo "== done: https://$DOMAIN  (admin code: ADMIN_CODE in /opt/kvart/.env)"
# push reports to the "reports" branch if the remote accepts pushes (HEAD and working tree are untouched)
(
  export GIT_INDEX_FILE=/tmp/kvart-report-index
  git read-tree HEAD && git add -f reports/*.log reports/*.json 2>/dev/null
  C=$(git -c user.name=server -c user.email=server@kvart commit-tree "$(git write-tree)" -p HEAD -m "server report $(date -Is)")
  GIT_TERMINAL_PROMPT=0 timeout 20 git push -q -f origin "$C:refs/heads/kvart-reports" </dev/null
) >/dev/null 2>&1 && echo "report pushed" || true

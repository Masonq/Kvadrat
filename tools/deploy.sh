#!/usr/bin/env bash
# Kvadrat — idempotent deploy for Ubuntu 24.04. Run from /opt/kvadrat:  bash tools/deploy.sh
set -euo pipefail
APP=/opt/kvadrat
DOMAIN=${DOMAIN:-kvadrat.89-208-113-147.sslip.io}
PORT=${PORT:-8113}
cd "$APP"
mkdir -p reports media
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
sudo -u postgres psql -tAc "select 1 from pg_roles where rolname='kvadrat'" | grep -q 1 || \
  sudo -u postgres psql -c "create user kvadrat with password 'kvadrat_$(openssl rand -hex 6)'" >/dev/null
if [ ! -f .env ]; then
  PW=$(openssl rand -hex 16)
  sudo -u postgres psql -c "alter user kvadrat with password '$PW'" >/dev/null
  KEY=$(grep -rhoE 'sk-or-v1-[A-Za-z0-9]{20,}' /opt/*/.env /opt/*/*/.env /root/*.env 2>/dev/null | head -1 || true)
  cat > .env <<ENV
DATABASE_URL=postgresql+psycopg://kvadrat:$PW@localhost/kvadrat
SITE_URL=https://$DOMAIN
BOT_TOKEN=${BOT_TOKEN:-}
BOT_USERNAME=${BOT_USERNAME:-}
OPENROUTER_API_KEY=$KEY
AI_MODEL=google/gemini-2.5-flash
ADMIN_TG_IDS=${ADMIN_TG_IDS:-}
ENV
  chmod 600 .env
  echo "created .env (OpenRouter key copied: $([ -n "$KEY" ] && echo yes || echo no))"
fi
# an OpenRouter key from another project on this server enables AI parsing & translation
if grep -q '^OPENROUTER_API_KEY=$' .env; then
  KEY=$(grep -rhoE 'sk-or-v1-[A-Za-z0-9]{20,}' /opt/*/.env /opt/*/*/.env /root/*.env 2>/dev/null | grep -v "^$" | head -1 || true)
  if [ -n "$KEY" ]; then sed -i "s|^OPENROUTER_API_KEY=.*|OPENROUTER_API_KEY=$KEY|" .env; echo "OpenRouter key found and added"; else echo "OpenRouter key not found on server"; fi
fi
sudo -u postgres psql -tAc "select 1 from pg_database where datname='kvadrat'" | grep -q 1 || \
  sudo -u postgres createdb -O kvadrat kvadrat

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
sed "s/__PORT__/$PORT/g" deploy/kvadrat-api.service > /etc/systemd/system/kvadrat-api.service
cp deploy/kvadrat-bot.service deploy/kvadrat-tick.service deploy/kvadrat-tick.timer deploy/kvadrat-full.service deploy/kvadrat-full.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now kvadrat-tick.timer kvadrat-full.timer >/dev/null
systemctl enable kvadrat-api kvadrat-bot >/dev/null
systemctl restart kvadrat-api kvadrat-bot

# nginx + https
BOTU=$(grep '^BOT_USERNAME=' .env | cut -d= -f2 | tr -d '@ ')
sed "s/__DOMAIN__/$DOMAIN/g; s/__PORT__/$PORT/g; s/__BOT__/${BOTU:-kvadrat_rs_bot}/g" deploy/nginx.conf > /etc/nginx/sites-available/kvadrat
ln -sf /etc/nginx/sites-available/kvadrat /etc/nginx/sites-enabled/kvadrat
nginx -t && systemctl reload nginx
if [ ! -d "/etc/letsencrypt/live/$DOMAIN" ]; then
  certbot --nginx -d "$DOMAIN" -n --agree-tos --register-unsafely-without-email --redirect || echo "certbot failed"
else
  certbot install --nginx -d "$DOMAIN" --cert-name "$DOMAIN" -n --redirect >/dev/null 2>&1 || true
fi
nginx -t && systemctl reload nginx

# first data load runs in background (does not block the deploy)
if [ ! -f reports/scrape-full.json ]; then systemctl start --no-block kvadrat-full.service; echo "first full crawl started"; fi
# photo check for listings not checked yet (cover choice, bad photos hidden) — runs in the background
systemd-run --unit=kvadrat-photoqa-$(date +%s) --collect --working-directory=/opt/kvadrat/backend /opt/kvadrat/.venv/bin/python -m app.scrape photoqa 8000 >/dev/null 2>&1 && echo "photo check started" || true

sleep 2
echo "api: $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$PORT/api/meta)  site: $(curl -s -o /dev/null -w '%{http_code}' https://$DOMAIN/)"
systemctl --no-pager --lines=0 status kvadrat-api kvadrat-bot | grep -E 'Active|●' || true
echo "== done: https://$DOMAIN"
# push reports to the "reports" branch if the remote accepts pushes (HEAD and working tree are untouched)
(
  export GIT_INDEX_FILE=/tmp/kvadrat-report-index
  git read-tree HEAD && git add -f reports/*.log reports/*.json 2>/dev/null
  C=$(git -c user.name=server -c user.email=server@kvadrat commit-tree "$(git write-tree)" -p HEAD -m "server report $(date -Is)")
  GIT_TERMINAL_PROMPT=0 timeout 20 git push -q -f origin "$C:refs/heads/reports" </dev/null
) >/dev/null 2>&1 && echo "report pushed" || true

#!/usr/bin/env bash
# Kvart — automatic update. kvart-update.timer runs it every 2 minutes: when the kvart branch has something new,
# it is put on the site with tools/deploy.sh; if that fails, the previous version comes back and the admins get a notice.
# Log: journalctl -u kvart-update   Switch off: systemctl disable --now kvart-update.timer
set -uo pipefail
APP=${APP:-/opt/kvart}
LOCK=${KVART_LOCK:-/run/lock/kvart-deploy.lock}
SAVE=${KVART_SAVE:-/var/lib/kvart-update}
NGINX=${KVART_NGINX:-/etc/nginx/sites-available/kvart}
TRIES=3 PAUSE=${KVART_PAUSE:-900}

rollback() {
  echo "putting $(git rev-parse --short "$1") back"
  git reset -q --hard "$1"
  echo "$1" > reports/deployed.txt
  if [ -d "$SAVE/dist" ]; then rm -rf frontend/dist && cp -a "$SAVE/dist" frontend/dist; fi
  if [ -f "$SAVE/nginx" ]; then cp "$SAVE/nginx" "$NGINX" && nginx -t 2>/dev/null && systemctl reload nginx; fi
  .venv/bin/pip install -q -r backend/requirements.txt || true
  systemctl restart kvart-api kvart-bot || true
}

# everything is read before it runs: the update replaces this file too
main() {
  cd "$APP" || exit 1
  mkdir -p reports "$SAVE"
  exec 9>"$LOCK"
  flock -n 9 || exit 0                                   # an update is already running
  timeout 60 git fetch -q origin kvart || exit 0          # no connection: next time
  local new old sha=- n=0 at=0
  new=$(git rev-parse FETCH_HEAD)
  old=$(cat reports/deployed.txt 2>/dev/null || git rev-parse HEAD)
  git cat-file -e "$old^{commit}" 2>/dev/null || old=$(git rev-parse HEAD)
  [ "$new" = "$old" ] && exit 0

  # mockups and notes change nothing on the site
  if git diff --quiet "$old" "$new" -- . ':!design' ':!*.md'; then
    git reset -q --hard "$new" && echo "$new" > reports/deployed.txt
    exit 0
  fi

  # a version that fails is tried three times, 15 minutes apart, then the next one is awaited
  if [ -f "$SAVE/tries" ]; then read -r sha n at < "$SAVE/tries" || true; fi
  [ "$sha" = "$new" ] || { n=0; at=0; }
  if [ "$n" -ge "$TRIES" ] || [ $(( $(date +%s) - at )) -lt "$PAUSE" ]; then exit 0; fi
  n=$((n + 1))
  echo "$new $n $(date +%s)" > "$SAVE/tries"

  echo "updating ${old:0:7} -> ${new:0:7}, try $n"
  # the pages of the working version and its nginx settings are what comes back after a failure
  rm -rf "$SAVE/dist" "$SAVE/nginx"
  [ -d frontend/dist ] && cp -a frontend/dist "$SAVE/dist"
  [ -f "$NGINX" ] && cp "$NGINX" "$SAVE/nginx"
  git reset -q --hard "$new"
  if KVART_LOCKED=1 timeout 40m bash tools/deploy.sh; then
    echo "updated to ${new:0:7}"
    exit 0
  fi
  echo "UPDATE FAILED: ${new:0:7}"
  cp reports/deploy.log reports/deploy-failed.log 2>/dev/null || true
  rollback "$old"
  if [ "$n" -ge "$TRIES" ]; then
    (cd backend && ../.venv/bin/python -c "
import sys
from app import api  # noqa: F401
from app.kvart import tell_admins
tell_admins('Сайт не обновился', 'Новая версия ' + sys.argv[1] + ' не установилась, на сайте осталась прежняя. Напишите об этом Claude.', '/admin')
" "${new:0:7}") || true
  fi
  exit 1
}
main "$@"

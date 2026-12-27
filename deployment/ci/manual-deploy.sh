#!/bin/bash
# Run as root from a verified tooling checkout. Argument: approved application SHA.
set -Eeuo pipefail
umask 077
export PATH=/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

if [[ $# != 1 || ! $1 =~ ^[0-9a-f]{40}$ || $(id -u) != 0 ]]; then
  echo "Run as root with one approved full application commit SHA." >&2
  exit 2
fi

sha=$1
# Ordinary manual releases preserve configuration and existing business records.
# Auxiliary provisioning requires a separately reviewed, explicit opt-in.
export MLKINO_PRESERVE_LIVE_STATE=${MLKINO_PRESERVE_LIVE_STATE:-1}
[[ $MLKINO_PRESERVE_LIVE_STATE == 0 || $MLKINO_PRESERVE_LIVE_STATE == 1 ]] || exit 2
repo=https://github.com/Asajadafsar/mlkino.git
tools=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
base=/opt/mlkino
venv=$base/venv
helpers=/usr/local/libexec
controller=$helpers/mlkino-deploy
checker=$helpers/mlkino-check-dependencies

test ! -L "$base"
test "$(stat -c '%u' "$base")" = 0
exec 9<"$base"
flock -n 9
test -L "$base/current"
active=$(readlink -e "$base/current")
[[ "$active" == "$base/releases/"* && -d "$active" ]]
test -r /etc/mlkino/mlkino.env
for svc in mlkino-backend.service mlkino-landing.service; do
  systemctl is-active --quiet "$svc"
done
"$venv/bin/python" -I -c 'import sys; sys.exit(sys.version_info < (3, 13))'
test "$(node -p 'process.versions.node.split(".")[0]')" = 24
nginx -t

work=$(mktemp -d /var/tmp/mlkino-reviewed.XXXXXX)
build=
cleanup() {
  if [[ -n "$build" ]]; then rm -rf -- "$build"; fi
  rm -rf -- "$work"
}
trap cleanup EXIT
chmod 0711 "$work"
(
  umask 022
  git clone --single-branch --branch codex/latest "$repo" "$work/src"
  git -C "$work/src" merge-base --is-ancestor "$sha" refs/remotes/origin/codex/latest
  git -C "$work/src" -c advice.detachedHead=false checkout --detach "$sha"
)
test "$(git -C "$work/src" rev-parse HEAD)" = "$sha"
test "$(readlink -e "$base/current")" = "$active"
if [[ $MLKINO_PRESERVE_LIVE_STATE == 1 ]]; then
  old_sms=0; new_sms=0
  [[ ! -f $active/accounts/services/sms_state.py ]] || old_sms=1
  [[ ! -f $work/src/accounts/services/sms_state.py ]] || new_sms=1
  [[ $old_sms == "$new_sms" ]] || { echo 'SMS protocol transition requires separate maintenance review; no environment changes performed.' >&2; exit 1; }
fi
if [[ ! -d /var/backups/mlkino ]]; then
  install -d -o root -g root -m 0700 /var/backups/mlkino
fi
record=$(mktemp -d "/var/backups/mlkino/manual-${sha}.XXXXXX")
chmod 0700 "$record"
printf '%s\n' "$active" > "$record/previous-release"
printf '%s\n' "$sha" > "$record/approved-sha"
readlink -e "$venv" > "$record/python-environment"
"$venv/bin/python" --version > "$record/python-version"
node --version > "$record/node-version"
printf 'Release record: %s\n' "$record"

# The checker runs inside the existing venv, as the application account.
# Do not install dependencies into production or edit its requirements files.
install -d -o root -g root -m 0755 "$helpers"
install -o root -g root -m 0644 "$tools/check_dependencies.py" "$checker"
runuser -u mlkino -g www-data -- "$venv/bin/python" -I "$checker" "$active" "$work/src"

# Check with the actual application credentials before building the release.
install -o root -g root -m 0644 "$tools/migrate.py" "$helpers/mlkino-migrate"
if ! python3 "$tools/deploy.py" --check-database; then
  timeout 10s runuser -u postgres -- /usr/bin/psql -X --no-password \
    --host=/var/run/postgresql --port=5432 --dbname=postgres --command="
      SELECT current_setting('max_connections') AS max_connections,
             current_setting('superuser_reserved_connections') AS superuser_reserved;
      SELECT datname, usename, application_name, state, count(*) AS sessions
      FROM pg_stat_activity WHERE backend_type = 'client backend'
      GROUP BY datname, usename, application_name, state ORDER BY sessions DESC;
    " || true
  exit 1
fi

# Application resumes live outside Nginx's public media tree.
private_resumes=/var/lib/mlkino/private-resumes
test ! -L "$private_resumes"
install -d -o mlkino -g www-data -m 0700 "$private_resumes"
runuser -u mlkino -g www-data -- test -w "$private_resumes"

build=$(mktemp -d /var/tmp/mlkino-build.XXXXXX)
cp -a "$work/src" "$build/src"
chown -R nobody:nogroup "$build"
runuser -u nobody -- env -i PATH="$PATH" HOME="$build" \
  bash -s -- "$build/src" "$build/artifact" "$sha" <<'BUILD'
set -Eeuo pipefail
cd "$1"
npm --prefix frontend ci --legacy-peer-deps --no-audit --no-fund
CI=false PUBLIC_URL=/panel REACT_APP_API_URL=https://mlkino.com \
  REACT_APP_WS_URL=wss://mlkino.com GENERATE_SOURCEMAP=false npm --prefix frontend run build
npm --prefix landing ci --no-audit --no-fund
NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_API_URL=https://mlkino.com \
  NEXT_PUBLIC_PANEL_URL=https://mlkino.com/panel npm --prefix landing run build
python3 deployment/ci/package.py "$3" "$2"
cd "$2"
sha256sum -c SHA256SUMS
BUILD

# Keep a private copy for recovery if the release controller rejects activation.
install -o root -g root -m 0600 /etc/mlkino/mlkino.env "$work/mlkino.env.before"
if [[ $MLKINO_PRESERVE_LIVE_STATE == 0 ]]; then
  python3 "$tools/provision_sms.py" --active-release "$active"
fi

install -d -o root -g root -m 0700 /var/backups/mlkino/.ci
if [[ $MLKINO_PRESERVE_LIVE_STATE == 0 && "${MLKINO_ENABLE_LOCAL_TURN:-0}" == 1 ]]; then
  python3 "$tools/provision_turn.py"
fi
install -d -o mlkino -g www-data -m 0750 /var/lib/mlkino/map-tiles
install -o root -g root -m 0755 "$tools/deploy.py" "$controller"
if ! runuser -u nobody -- cat "$build/artifact/release.tar.gz" | "$controller"; then
  if [[ $MLKINO_PRESERVE_LIVE_STATE == 0 && "$(readlink -e "$base/current")" == "$active" ]] && ! cmp -s "$work/mlkino.env.before" /etc/mlkino/mlkino.env; then
    restored=$(mktemp /etc/mlkino/.mlkino.env.restore.XXXXXX)
    install -o root -g root -m 0600 "$work/mlkino.env.before" "$restored"
    mv -T "$restored" /etc/mlkino/mlkino.env
    systemctl restart mlkino-backend.service
  fi
  exit 1
fi

test "$(readlink -e "$base/current")" = "$base/releases/$sha"
for svc in mlkino-backend.service mlkino-landing.service; do
  systemctl is-active "$svc"
done
for url in https://mlkino.com/ https://mlkino.com/panel/ https://mlkino.com/api/panel/public/catalog/; do
  test "$(curl -fsS --noproxy '*' --max-time 15 -o /dev/null -w '%{http_code}' "$url")" = 200
  printf 'HTTP 200 %s\n' "$url"
done

# Timer provisioning is a configuration change, separate from an ordinary release.
if [[ $MLKINO_PRESERVE_LIVE_STATE == 0 ]]; then
  for unit in mlkino-referrals.service mlkino-referrals.timer; do
    install -o root -g root -m 0644 "$work/src/deployment/single-domain/$unit" "/etc/systemd/system/$unit"
  done
  systemctl daemon-reload
  systemctl enable --now mlkino-referrals.timer
  systemctl is-active --quiet mlkino-referrals.timer
fi

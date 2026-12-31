#!/usr/bin/env bash
# Run as a regular user on an isolated Linux CI runner with clamd installed.
set -euo pipefail
work=$(mktemp -d)
cleanup() {
  if [[ -n ${api:-} ]]; then kill "$api" || true; fi
  if [[ -n ${daemon:-} ]]; then kill "$daemon" || true; fi
  rm -rf -- "$work"
}
trap cleanup EXIT
export CLAMD_SOCKET="$work/clamd.sock"
export SCANNER_TOKEN=$(openssl rand -hex 32)
# An isolated test database, never suitable for production.
marker='clearpath-fictional-test-signature-2026'
printf 'ClearpathTest:0:*:%s\n' "$(printf %s "$marker" | od -An -tx1 -v | tr -d ' \n')" > "$work/test.ndb"
printf 'LocalSocket %s\nDatabaseDirectory %s\nForeground yes\n' "$CLAMD_SOCKET" "$work" > "$work/clamd.conf"
clamd --config-file="$work/clamd.conf" &
daemon=$!
node scripts/scanner.mjs &
api=$!
for i in {1..50}; do
  if [[ -S $CLAMD_SOCKET ]] && curl -s -o /dev/null http://127.0.0.1:8787; then break; fi
  sleep .1
done
kill -0 "$api" "$daemon"
scan() {
  curl -sS --max-time 15 -o "$work/body" -w '%{http_code}' -H "Authorization: Bearer ${2-$SCANNER_TOKEN}" --data-binary "$1" http://127.0.0.1:8787
}
[[ $(scan clean wrong) == 403 ]]
[[ $(scan '') == 413 ]]
[[ $(scan clean) == 200 ]]
jq -e --arg hash "$(printf clean | sha256sum | cut -d' ' -f1)" '.clean == true and .sha256 == $hash' "$work/body"
[[ $(scan "$marker") == 422 ]]
kill "$daemon"
wait "$daemon" || true
unset daemon
[[ $(scan clean) == 503 ]]
echo 'ClamAV integration checks passed'

#!/usr/bin/env bash
# Runs tests/api.test.ts against PHP's built-in server and a MySQL/MariaDB
# database. Uses DB_NAME, DB_USER and DB_PASS; the database should be a scratch one.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f dist/api.php ] || { echo "Run the build first." >&2; exit 1; }

port="${API_PORT:-8099}"
work="$(mktemp -d)"
trap 'kill "${server:-}" 2>/dev/null || true; rm -rf "$work"' EXIT
mkdir -p "$work/tmp"
cp -r dist "$work/site"
cat > "$work/kiyan-config.php" <<PHP
<?php return ['db_host' => '${DB_HOST:-localhost}', 'db_user' => '${DB_USER:-goals}', 'db_pass' => '${DB_PASS:-goals}', 'db_name' => '${DB_NAME:-goals_test}',
  'admin_password' => 'owner-password', 'token_secret' => 'test-secret-test-secret-test-secret'];
PHP
PHP_CLI_SERVER_WORKERS=8 TMPDIR="$work/tmp" php -d sys_temp_dir="$work/tmp" -S "127.0.0.1:$port" -t "$work/site" >"$work/php.log" 2>&1 &
server=$!
for _ in $(seq 50); do curl -s -o /dev/null "127.0.0.1:$port/api.php" && break; sleep 0.1; done
API_URL="http://127.0.0.1:$port" npx vitest run tests/api.test.ts || { grep -iE "goal api|goal page|fatal|warning" "$work/php.log" >&2 || true; exit 1; }
if grep -iE "warning|notice|deprecated|fatal" "$work/php.log" >&2; then exit 1; fi

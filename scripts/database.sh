#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:-start}" in
 start)
  command -v initdb >/dev/null || { echo 'Install PostgreSQL and add its bin directory to PATH.'; exit 1; }
  mkdir -p .local
  if [ ! -f .local/postgres/PG_VERSION ]; then initdb -D .local/postgres -A trust --no-locale -E UTF8; fi
  if ! pg_ctl -D .local/postgres status >/dev/null 2>&1; then pg_ctl -D .local/postgres -l .local/postgres.log -o '-p 54329 -h 127.0.0.1 -k /tmp' start; fi
  if ! psql -h 127.0.0.1 -p 54329 -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname='bizcore'" | grep -q 1; then createdb -h 127.0.0.1 -p 54329 bizcore; fi
  ;;
 stop) pg_ctl -D .local/postgres stop ;;
 *) echo 'Usage: bash scripts/database.sh [start|stop]'; exit 1 ;;
esac

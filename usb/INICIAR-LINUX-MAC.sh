#!/usr/bin/env bash
set -eu

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"

if ! command -v node >/dev/null 2>&1; then
  echo "[ERRO] Node.js nao foi encontrado. Instale Node.js 18 LTS ou superior."
  exit 1
fi

exec node "$SCRIPT_DIR/launcher.js"

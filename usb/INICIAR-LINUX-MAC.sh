#!/usr/bin/env bash
set -eu

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
ROOT="$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)"

if ! command -v node >/dev/null 2>&1; then
  echo "[ERRO] Node.js nao foi encontrado. Instale uma versao LTS."
  exit 1
fi

cd "$ROOT"
echo "Gemini-Code USB: http://127.0.0.1:4177"
echo "Feche este terminal para encerrar o servidor."
if command -v xdg-open >/dev/null 2>&1; then
  xdg-open http://127.0.0.1:4177 >/dev/null 2>&1 || true
elif command -v open >/dev/null 2>&1; then
  open http://127.0.0.1:4177 >/dev/null 2>&1 || true
fi
exec node cyber-web/server.js

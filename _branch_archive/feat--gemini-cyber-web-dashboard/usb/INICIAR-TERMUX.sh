#!/data/data/com.termux/files/usr/bin/bash
set -eu

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
ROOT="$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)"

echo
echo "=========================================="
echo "          GEMINI-CODE - USB"
echo "=========================================="
echo "Este inicializador abre o painel local."
echo "Nenhum comando oculto sera executado."
echo
echo "Projeto: $ROOT"
echo "Endereco: http://127.0.0.1:4177"
echo

if ! command -v node >/dev/null 2>&1; then
  echo "[ERRO] Node.js nao foi encontrado no Termux."
  echo "Instale com: pkg install nodejs-lts"
  exit 1
fi

cd "$ROOT"
exec node cyber-web/server.js

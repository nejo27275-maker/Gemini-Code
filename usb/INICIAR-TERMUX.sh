#!/data/data/com.termux/files/usr/bin/bash
set -eu

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"

echo
echo "=========================================="
echo "          GEMINI-CODE - USB"
echo "=========================================="
echo "Inicializador manual para Android/Termux."
echo "Nenhum comando oculto sera executado."
echo

if ! command -v node >/dev/null 2>&1; then
  echo "[ERRO] Node.js nao foi encontrado no Termux."
  echo "Instale com: pkg install nodejs-lts"
  exit 1
fi

exec node "$SCRIPT_DIR/launcher.js"

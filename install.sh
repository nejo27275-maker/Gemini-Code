#!/data/data/com.termux/files/usr/bin/bash
# install.sh — instala (ou conserta) o gemini-code no Termux. Pode rodar de novo quantas vezes quiser.
#
# v0.54.0:
#  - o "pkg upgrade" vem ANTES de instalar qualquer coisa: um "pkg install" com o Termux desatualizado sobe o pacote e
#    deixa uma biblioteca dele para trás (o ffmpeg 9 pedindo o libplacebo.so.387, por exemplo);
#  - os comandos do pkg não leem o teclado (</dev/null) nem param para perguntar: o que você colar no terminal
#    enquanto eles rodam não é engolido;
#  - instala também o ffmpeg e o ImageMagick (editar vídeo e foto), sem parar se eles falharem;
#  - quem já tem o Node instalado não tem o Node trocado.
# v0.58.0: instala também o adb (android-tools), sem parar se ele falhar.
set -e

if [ -z "${PREFIX:-}" ] || ! command -v pkg >/dev/null 2>&1; then
  echo "Este instalador é para o Termux (Android). No PC: npm install && npm link (veja o README)."
  exit 1
fi

PKG_OPCOES=(-y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold)
export DEBIAN_FRONTEND=noninteractive

echo "== Atualizando os pacotes do Termux (tudo junto, para nenhuma biblioteca ficar para trás) =="
pkg upgrade "${PKG_OPCOES[@]}" </dev/null
# termina o que uma instalação anterior deixou pela metade (ex.: o ffmpeg que não configurou)
dpkg --configure -a </dev/null || true

echo "== Instalando o Node.js, o git e o Termux:API =="
if ! command -v node >/dev/null 2>&1; then
  pkg install "${PKG_OPCOES[@]}" nodejs-lts </dev/null
fi
pkg install "${PKG_OPCOES[@]}" git termux-api </dev/null

echo "== Instalando o ffmpeg e o ImageMagick (editar vídeo e foto) =="
pkg install "${PKG_OPCOES[@]}" ffmpeg imagemagick </dev/null \
  || echo "Aviso: não deu para instalar o ffmpeg/ImageMagick agora. O resto funciona; tente depois: pkg install ffmpeg imagemagick"

# v0.58.0: o adb do próprio celular (a proteção do celular, a TV e o video game usam), sem parar se falhar
echo "== Instalando o adb (proteção do celular, TV e video game) =="
pkg install "${PKG_OPCOES[@]}" android-tools </dev/null \
  || echo "Aviso: não deu para instalar o adb agora. O resto funciona; tente depois: pkg install android-tools"

echo "== Instalando dependências do gemini-code =="
cd "$(dirname "$0")"
npm install --omit=dev --no-audit --no-fund </dev/null \
  || echo "Aviso: o npm install falhou (sem internet?). Só o cowork precisa dele; tente depois: cd $(pwd) && npm install"

echo "== Deixando o comando disponível globalmente =="
chmod +x bin/gemini-code.js
# o link direto: aponta sempre para ESTA pasta (um "gemini-code" antigo no caminho deixava a versão velha respondendo)
ln -sf "$(pwd)/bin/gemini-code.js" "$PREFIX/bin/gemini-code"
hash -r 2>/dev/null || true

echo "== Instalando conhecimento fixo (GEMINI.md / AGENTS.md) =="
mkdir -p "$HOME/.gemini-code/knowledge"
for f in knowledge/*.md; do
  [ -e "$f" ] || continue
  destino="$HOME/.gemini-code/knowledge/$(basename "$f")"
  # nunca sobrescreve o que você já editou
  [ -e "$destino" ] || cp "$f" "$destino"
done
echo "== Instalando Skills locais =="
mkdir -p "$HOME/.gemini-code/skills"
for dir in skills/*/; do
  [ -d "$dir" ] || continue
  nome="$(basename "$dir")"
  destino="$HOME/.gemini-code/skills/$nome"
  # Skills personalizadas já instaladas nunca são sobrescritas.
  if [ ! -e "$destino/SKILL.md" ] && [ -f "$dir/SKILL.md" ]; then
    mkdir -p "$destino"
    cp "$dir/SKILL.md" "$destino/SKILL.md"
  fi
done

echo "== Instalando o code-ia (modelo próprio, sem download) =="
node bin/gemini-code.js code-ia status </dev/null || echo "(o code-ia se instala sozinho na primeira execução)"

echo "== Conferindo o ffmpeg, o ImageMagick e o Termux:API =="
node -e "const d=require('./src/diagnosticoMidia');d.checarMidia().then((e)=>{const a=d.avisosDeMidia(e);if(!a.length)console.log('Tudo certo.');for(const x of a)console.log('Aviso: '+x)}).catch(()=>{})" </dev/null || true

echo ""
echo "Instalação concluída: $(node bin/gemini-code.js --version </dev/null 2>/dev/null || echo gemini-code)"
echo "Abra o site (conversa, voz, foto e vídeo, aliados):"
echo "  gemini-code site --abrir"
echo "Na primeira vez, a página pede a chave do Gemini (grátis em https://aistudio.google.com/apikey)."
echo "Para atualizar depois: gemini-code atualizar"
echo ""
echo "Dica: instale também o app 'Termux:API' (da mesma loja de onde veio o Termux) para o microfone, a voz e a câmera."

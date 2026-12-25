#!/usr/bin/env bash
# app/android/construir.sh (v0.59.0; v0.107.0: o app com as páginas dentro) — constrói o APK do Gemini Code só com o
# Android SDK (aapt2, d8, zipalign, apksigner), o JDK e o Node, sem Gradle e sem baixar nada da internet.
#   ANDROID_HOME=/caminho/do/sdk bash app/android/construir.sh
# Chave de assinatura: a sua, se você passar GEMINI_APK_CHAVE (arquivo .jks), GEMINI_APK_APELIDO e GEMINI_APK_SENHA
# (a senha só pelo ambiente, nunca na linha de comando); sem isso, uma chave de teste criada aqui (instala, mas um APK
# de outra construção pede desinstalar o anterior).
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [ -z "$SDK" ] || [ ! -d "$SDK" ]; then echo "Erro: defina ANDROID_HOME com a pasta do Android SDK." >&2; exit 1; fi
BT="$(ls -d "$SDK"/build-tools/*/ 2>/dev/null | sort -V | tail -1)"
PLAT="$(ls -d "$SDK"/platforms/android-*/ 2>/dev/null | sort -V | tail -1)"
BT="${BT%/}"
PLAT="${PLAT%/}"
if [ -z "$BT" ] || [ ! -x "$BT/aapt2" ]; then echo "Erro: falta o build-tools (aapt2) no Android SDK." >&2; exit 1; fi
if [ -z "$PLAT" ] || [ ! -f "$PLAT/android.jar" ]; then echo "Erro: falta uma plataforma (android.jar) no Android SDK." >&2; exit 1; fi
for prog in javac node zip; do command -v "$prog" >/dev/null || { echo "Erro: falta o $prog." >&2; exit 1; }; done
echo "SDK: $(basename "$BT") / $(basename "$PLAT")"

OUT="$AQUI/build"
rm -rf "$OUT"
mkdir -p "$OUT/res" "$OUT/classes" "$OUT/dex" "$OUT/gen"
node "$AQUI/gerar-icones.js" "$OUT/res-icones"
node "$AQUI/gerar-web.js" "$OUT/assets/web"
"$BT/aapt2" compile --dir "$AQUI/res" -o "$OUT/res/base.zip"
"$BT/aapt2" compile --dir "$OUT/res-icones" -o "$OUT/res/icones.zip"
# GEMINI_APK_DEBUG=1: só para testar aqui (deixa inspecionar as páginas pelo adb); nunca num APK para usar
"$BT/aapt2" link -I "$PLAT/android.jar" --manifest "$AQUI/AndroidManifest.xml" --java "$OUT/gen" -A "$OUT/assets" \
  ${GEMINI_APK_DEBUG:+--debug-mode} -o "$OUT/sem-codigo.apk" "$OUT/res/base.zip" "$OUT/res/icones.zip"
find "$AQUI/src" "$OUT/gen" -name '*.java' > "$OUT/fontes.txt"
javac --release 11 -encoding UTF-8 -classpath "$PLAT/android.jar" -d "$OUT/classes" "@$OUT/fontes.txt"
find "$OUT/classes" -name '*.class' > "$OUT/classes.txt"
"$BT/d8" --min-api 24 --lib "$PLAT/android.jar" --output "$OUT/dex" "@$OUT/classes.txt"
cp "$OUT/sem-codigo.apk" "$OUT/sem-assinatura.apk"
(cd "$OUT/dex" && zip -q -X "$OUT/sem-assinatura.apk" classes.dex)
"$BT/zipalign" -f -p 4 "$OUT/sem-assinatura.apk" "$OUT/alinhado.apk"

if [ -n "${GEMINI_APK_CHAVE:-}" ]; then
  KS="$GEMINI_APK_CHAVE"
  APELIDO="${GEMINI_APK_APELIDO:-gemini-code}"
  [ -n "${GEMINI_APK_SENHA:-}" ] || { echo "Erro: falta GEMINI_APK_SENHA (a senha da chave)." >&2; exit 1; }
else
  KS="$OUT/teste.jks"
  APELIDO="teste"
  GEMINI_APK_SENHA="$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')"
  export GEMINI_APK_SENHA
  keytool -genkeypair -keystore "$KS" -storetype PKCS12 -alias "$APELIDO" -keyalg RSA -keysize 3072 -validity 10000 \
    -dname "CN=Gemini Code (teste)" -storepass:env GEMINI_APK_SENHA -keypass:env GEMINI_APK_SENHA >/dev/null 2>&1
  echo "Aviso: assinado com uma chave de teste (para atualizar sem desinstalar, use sempre a mesma chave sua)."
fi
"$BT/apksigner" sign --ks "$KS" --ks-key-alias "$APELIDO" --ks-pass env:GEMINI_APK_SENHA --key-pass env:GEMINI_APK_SENHA \
  --out "$AQUI/gemini-code.apk" "$OUT/alinhado.apk"
"$BT/apksigner" verify "$AQUI/gemini-code.apk"
rm -rf "$OUT" # as etapas (e a chave de teste, se foi usada): só o APK pronto fica
echo "APK pronto: $AQUI/gemini-code.apk"

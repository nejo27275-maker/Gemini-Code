#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
fail=0
check_cmd() { if command -v "$1" >/dev/null 2>&1; then printf 'OK   %s: %s\n' "$1" "$(command -v "$1")"; else printf 'FALTA %s\n' "$1"; fail=1; fi; }
check_cmd java
check_cmd git
check_cmd python3
java -version 2>&1 | head -n 1 || true
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
if [[ -z "$SDK" ]]; then
  echo "FALTA ANDROID_SDK_ROOT/ANDROID_HOME. Instale Android SDK via Android Studio e exporte a variável."
  fail=1
else
  echo "SDK: $SDK"
  # API 37 is published as android-37.0; AGP resolves compileSdk 37 as android-37.
  # Create the compatibility alias expected by AGP when the dotted platform is installed.
  if [[ ! -e "$SDK/platforms/android-37" && ! -L "$SDK/platforms/android-37" && -d "$SDK/platforms/android-37.0" ]]; then
    ln -s "android-37.0" "$SDK/platforms/android-37"
    echo "OK   criada compatibilidade platforms/android-37 -> android-37.0"
  fi
  # Android Gradle Plugin precisa da versão CMake registrada dentro do Android SDK.
  # Validar o executável no SDK, não apenas um cmake genérico encontrado no PATH.
  for path in "platforms/android-37/android.jar" "ndk/29.0.13113456/source.properties"; do
    if [[ -e "$SDK/$path" ]]; then echo "OK   $SDK/$path";
    elif [[ "$path" == "platforms/android-37/android.jar" ]]; then echo "FALTA $SDK/$path (instale platforms;android-37.0 pelo SDK Manager)"; fail=1;
    else echo "FALTA $SDK/$path"; fail=1; fi
  done
  if [[ -x "$SDK/cmake/3.31.6/bin/cmake" ]]; then
    echo "OK   SDK CMake: $SDK/cmake/3.31.6/bin/cmake"
  else
    echo "FALTA $SDK/cmake/3.31.6/bin/cmake (instale cmake;3.31.6 pelo SDK Manager)"
    fail=1
  fi
  if [[ -x "$SDK/cmake/3.31.6/bin/ninja" ]]; then
    echo "OK   SDK Ninja: $SDK/cmake/3.31.6/bin/ninja"
  elif command -v ninja >/dev/null 2>&1; then
    echo "OK   ninja: $(command -v ninja)"
  else
    echo "FALTA ninja (instale Ninja junto ao CMake ou disponibilize-o no PATH)"
    fail=1
  fi
fi
if [[ -d "$ROOT/external/llama.cpp/examples/llama.android/lib" ]]; then echo "OK   fonte nativa Android preparada"; else echo "PENDENTE: execute bash scripts/bootstrap-llama.sh (requer internet e git)."; fi
if [[ "$fail" -ne 0 ]]; then
  echo "Ambiente ainda não está pronto para compilar." >&2
  exit 2
fi
echo "Ambiente básico validado. Isso não equivale a um build aprovado."

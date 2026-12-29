#!/usr/bin/env bash
# evals/motor.sh PASTA MODELO (v0.112.0) — deixa em PASTA o que o evals/comparar.js precisa: o llama-server (compilado aqui,
# para o processador daqui) e o modelo aberto. Tudo com versão fixa e SHA-256 conferido; nada roda antes de conferir.
#   evals/motor.sh /tmp/motor q9b
#   node evals/comparar.js --motor /tmp/motor/llama-server --modelo /tmp/motor/q9b.gguf --versao antes=... --versao agora=.
# Precisa de: cmake, ninja (ou make), um compilador C++, curl e espaço para o modelo.
set -euo pipefail
pasta=${1:?uso: evals/motor.sh PASTA MODELO}; modelo=${2:?uso: evals/motor.sh PASTA q4b|q9b|oss20b}
case $modelo in # licença Apache 2.0 nos três
  q4b)    repo=ai/qwen3.5; sha=00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4;; # Qwen3.5-4B Q4_K_M, 2,7 GB
  q9b)    repo=ai/qwen3.5; sha=03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8;; # Qwen3.5-9B Q4_K_M, 5,7 GB
  oss20b) repo=ai/gpt-oss; sha=10fe673de12c20b74b8d670a9fdf0fd36b43b0a86ffc04daeb175c0a2b98c4f9;; # gpt-oss-20b, 11,9 GB
  *) echo "Modelo desconhecido: $modelo (use q4b, q9b ou oss20b)" >&2; exit 2;;
esac
fonte=https://files.pythonhosted.org/packages/c7/0b/e67c62de866c1bb72c5298cc13ac1d3e68e620d5d0c40ee4b9c4f5b1b857/xllamacpp-2026.12.13499.tar.gz
sha_fonte=61aedd79ce43258dafe21418aec0504b124d7ecb0e3489a942000337e456f5e9
mkdir -p "$pasta"; cd "$pasta"

conferir() { echo "$2  $1" | sha256sum --check --status || { echo "O arquivo $1 não é o esperado (SHA-256 diferente)." >&2; exit 1; }; }

baixar_modelo() {
  [ -s "$modelo.gguf" ] && return
  local t; t=$(curl -fsS --retry 3 "https://auth.docker.io/token?service=registry.docker.io&scope=repository:$repo:pull" | sed -n 's/.*"token" *: *"\([^"]*\)".*/\1/p')
  curl -fsSL --retry 5 --retry-all-errors -C - -H "Authorization: Bearer $t" -o "$modelo.parte" "https://registry-1.docker.io/v2/$repo/blobs/sha256:$sha"
  conferir "$modelo.parte" "$sha"; mv "$modelo.parte" "$modelo.gguf"
}

compilar() { # o llama.cpp, do pacote de código do xllamacpp no PyPI
  [ -x llama-server ] && return
  curl -fsSL --retry 5 -o fonte.tar.gz "$fonte"; conferir fonte.tar.gz "$sha_fonte"
  mkdir -p fonte; tar -xzf fonte.tar.gz -C fonte --strip-components=1 --no-same-owner
  local gerador=(); command -v ninja >/dev/null && gerador=(-G Ninja)
  cmake "${gerador[@]}" -S fonte/thirdparty/llama.cpp -B obra -DCMAKE_BUILD_TYPE=Release -DGGML_NATIVE=ON -DLLAMA_BUILD_TESTS=OFF \
    -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_CURL=OFF -DLLAMA_OPENSSL=OFF -DBUILD_SHARED_LIBS=OFF >obra.log 2>&1 || { tail -30 obra.log >&2; exit 1; }
  cmake --build obra --target llama-server -j "$(nproc)" >>obra.log 2>&1 || { tail -30 obra.log >&2; exit 1; }
  cp obra/bin/llama-server .
}

baixar_modelo & baixando=$!
compilar
wait "$baixando"
ls -l llama-server "$modelo.gguf"

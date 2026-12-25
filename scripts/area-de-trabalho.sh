#!/usr/bin/env bash
# scripts/area-de-trabalho.sh x11|wayland COMANDO... (v0.107.0) — roda o comando numa área de trabalho Linux de verdade, sem
# monitor, para tests/computadorDeVerdade.test.js e tests/vozDeVerdade.test.js: o Xvfb com o openbox, ou o Sway. Tem som (o
# microfone ouve o que sai no alto-falante), notificações e os leitores de tela, e tudo o que ela abre fecha no fim. A sessão
# de quem chama fica como está.
#   GEMINI_CODE_EXIGIR_PC=1 scripts/area-de-trabalho.sh x11 node --test tests/computadorDeVerdade.test.js
set -u
if [ "${1:-}" != --dentro ]; then
  case "${1:-}" in x11|wayland) [ $# -gt 1 ] ;; *) false ;; esac || { echo "uso: $0 x11|wayland COMANDO..." >&2; exit 2; }
  XDG_RUNTIME_DIR="$(mktemp -d "${TMPDIR:-/tmp}/gc-area-XXXXXX")"; export XDG_RUNTIME_DIR
  chmod 700 "$XDG_RUNTIME_DIR"
  dbus-run-session -- "$0" --dentro "$@"; codigo=$?
  rm -rf "$XDG_RUNTIME_DIR"
  exit "$codigo"
fi
tipo="$2"; shift 2
export LANG=C.UTF-8
abertos=()
ligar() { "$@" >/dev/null 2>&1 & abertos+=("$!"); }
parar() { kill "${abertos[@]}" 2>/dev/null; wait 2>/dev/null; }
trap parar EXIT
# espera "$@" dar certo, por até 10 s
ate() { for _ in $(seq 100); do "$@" && return; sleep 0.1; done; echo "não aconteceu: $*" >&2; exit 1; }

if [ "$tipo" = x11 ]; then
  unset WAYLAND_DISPLAY SWAYSOCK
  export XDG_SESSION_TYPE=x11 XDG_CURRENT_DESKTOP=openbox
  Xvfb -displayfd 5 -screen 0 1280x800x24 5>"$XDG_RUNTIME_DIR/tela" >/dev/null 2>&1 & abertos+=("$!")
  ate test -s "$XDG_RUNTIME_DIR/tela"
  DISPLAY=":$(cat "$XDG_RUNTIME_DIR/tela")"; export DISPLAY
  ligar openbox
else
  unset DISPLAY WAYLAND_DISPLAY SWAYSOCK
  export XDG_SESSION_TYPE=wayland XDG_CURRENT_DESKTOP=sway WLR_BACKENDS=headless WLR_LIBINPUT_NO_DEVICES=1 WLR_RENDERER=pixman
  printf '%s\n' 'output HEADLESS-1 resolution 1280x800' 'for_window [title="Cadastro"] floating enable' 'default_border none' > "$XDG_RUNTIME_DIR/sway.conf"
  ligar sway -c "$XDG_RUNTIME_DIR/sway.conf"
  ate bash -c 'compgen -G "$XDG_RUNTIME_DIR/sway-ipc.*.sock" >/dev/null && compgen -G "$XDG_RUNTIME_DIR/wayland-?" >/dev/null'
  SWAYSOCK="$(compgen -G "$XDG_RUNTIME_DIR/sway-ipc.*.sock" | head -1)"; export SWAYSOCK
  WAYLAND_DISPLAY="$(basename "$(compgen -G "$XDG_RUNTIME_DIR/wayland-?" | head -1)")"; export WAYLAND_DISPLAY
  # um computador de verdade tem mouse e teclado; sem eles, os apps nem se preparam para receber cliques e teclas
  ligar node "$(dirname "$0")/../tests/fixtures/janela/mouseDoWayland.js"
  ligar wtype -s 3600000 -k F13
fi
ligar pulseaudio --daemonize=no --exit-idle-time=-1 -n -L 'module-null-sink sink_name=teste' -L module-native-protocol-unix
ate bash -c 'pactl info >/dev/null 2>&1'
pactl set-default-sink teste
pactl set-default-source teste.monitor
# sem ninguém tocando, esta placa de som trabalha em blocos de 2 segundos: um som mudo a deixa no ritmo de uma de verdade
ligar pacat --latency-msec=20 --format=s16le /dev/zero
ligar dunst
sleep 2.2
"$@"

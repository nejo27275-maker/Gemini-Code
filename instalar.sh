#!/usr/bin/env bash
# instalar.sh (v0.110.0) — instala o gemini-code com uma linha, no Termux (Android), no Linux e no Mac:
#   curl -fsSL https://raw.githubusercontent.com/nejo27275-maker/Gemini-Code/main/instalar.sh | bash
# No Windows: instalar.ps1. Rodar de novo atualiza, sem apagar nada seu.
#
# O que ele faz, e só isso: baixa o gemini-code para ~/gemini-code (com o git) e deixa o comando "gemini-code" pronto.
#  - no Termux, chama o install.sh da própria pasta, que atualiza os pacotes e instala o Node, o ffmpeg e o resto;
#  - no Linux e no Mac, usa o Node 22 ou mais novo que você já tiver. Sem ele, pergunta e baixa o oficial do nodejs.org,
#    conferido pelo resumo SHA-256 que o site publica, para uma pasta só do gemini-code: não troca o Node do sistema, não
#    pede senha de administrador e não mexe em mais nada.
# Tudo mora numa função chamada na última linha: se a internet cair no meio do download, nada roda pela metade.
# --sim: não pergunta (aceita o Node). GEMINI_CODE_PASTA e GEMINI_CODE_RAMO mudam a pasta e o ramo.
set -u

REPO="${GEMINI_CODE_REPO:-https://github.com/nejo27275-maker/Gemini-Code.git}"
RAMO="${GEMINI_CODE_RAMO:-main}"
NODE_ORIGEM="${GEMINI_CODE_NODE:-https://nodejs.org/dist/latest-v24.x}"
NODE_MINIMO=22

diz() { printf '%s\n' "$*"; }
passo() { printf '\n== %s ==\n' "$*"; }
# parar "o que houve" "o que fazer"
parar() {
  printf '\nNão deu para instalar: %s\n' "$1" >&2
  [ -n "${2:-}" ] && printf 'O que fazer: %s\n' "$2" >&2
  exit 1
}
tem() { command -v "$1" >/dev/null 2>&1; }

perguntar() { # a resposta vem do teclado, mesmo com o script chegando pelo "curl | bash"
  [ "$SIM" = 1 ] && return 0
  { : </dev/tty; } 2>/dev/null || return 1
  printf '%s (s/n) ' "$1" >/dev/tty
  local r=''
  read -r r </dev/tty || return 1
  case "$r" in [sSyY]*) return 0 ;; *) return 1 ;; esac
}

node_serve() { # $1: um node; vale o 22 ou mais novo, e que abra de verdade
  local v
  v="$("$1" -p 'process.versions.node.split(".")[0]' 2>/dev/null </dev/null)" || return 1
  case "$v" in ''|*[!0-9]*) return 1 ;; esac
  [ "$v" -ge "$NODE_MINIMO" ]
}

como_instalar_git() {
  case "$(uname -s)" in
    Darwin) diz 'rode "xcode-select --install", espere terminar e rode esta linha de novo.' ;;
    *) if tem apt-get; then diz 'rode "sudo apt-get install -y git" e rode esta linha de novo.'
      elif tem dnf; then diz 'rode "sudo dnf install -y git" e rode esta linha de novo.'
      elif tem pacman; then diz 'rode "sudo pacman -S git" e rode esta linha de novo.'
      elif tem zypper; then diz 'rode "sudo zypper install git" e rode esta linha de novo.'
      else diz 'instale o git pelo programa de pacotes do seu sistema e rode esta linha de novo.'; fi ;;
  esac
}

baixar_codigo() {
  if [ -d "$PASTA/.git" ]; then
    passo "O gemini-code já está em $PASTA: trazendo a versão nova"
    # só avança: um arquivo mexido à mão nunca é descartado por aqui
    if atualizar_pasta; then
      diz 'Pronto.'
    else
      diz 'Aviso: não deu para trazer a versão nova agora; sigo com a que já está aqui. Depois: gemini-code atualizar'
    fi
    return 0
  fi
  if [ -e "$PASTA" ] && [ -n "$(ls -A "$PASTA" 2>/dev/null)" ]; then
    parar "a pasta $PASTA já existe e não é do gemini-code (não mexi nela)." "mude o nome dela, ou escolha outra: GEMINI_CODE_PASTA=\"\$HOME/outra-pasta\" antes do \"bash\"."
  fi
  passo "Baixando o gemini-code para $PASTA"
  # baixa ao lado e só depois troca o nome: uma queda no meio não deixa uma pasta pela metade
  local nova="$PASTA.baixando.$$"
  if ! git clone --quiet --depth 1 -b "$RAMO" "$REPO" "$nova" </dev/null; then
    case "$nova" in *.baixando.*) rm -rf -- "$nova" ;; esac
    parar 'o download do GitHub falhou.' 'confira a internet e rode a linha de novo. Se a rede bloqueia o GitHub, tente outra (os dados do celular, por exemplo).'
  fi
  [ -d "$PASTA" ] && rmdir "$PASTA"
  mv "$nova" "$PASTA" || parar "não consegui criar $PASTA." 'confira o espaço livre e a permissão da pasta.'
}

atualizar_pasta() { # o "gemini-code atualizar" confere a versão nova antes de ficar com ela; sem um Node que sirva, o git
  if [ -n "${NODE:-}" ] && [ -f "$PASTA/src/atualizar.js" ]; then "$NODE" "$PASTA/bin/gemini-code.js" atualizar --ramo "$RAMO" </dev/null; return $?; fi
  # sem --depth: numa cópia rasa, ele cortaria a ligação entre a versão daqui e a nova, e o git não saberia avançar
  git -C "$PASTA" fetch --quiet origin "+refs/heads/$RAMO:refs/remotes/origin/$RAMO" </dev/null \
    && git -C "$PASTA" merge --quiet --ff-only "refs/remotes/origin/$RAMO" </dev/null
}

achar_node() {
  NODE=''
  if tem node && node_serve node; then NODE="$(command -v node)"; return 0; fi
  if node_serve "$CASA_NODE/bin/node"; then NODE="$CASA_NODE/bin/node"; return 0; fi
  return 1
}

baixar_node() {
  local sistema arq
  case "$(uname -s)" in Linux) sistema=linux ;; Darwin) sistema=darwin ;; *) parar "não conheço este sistema ($(uname -s))." 'instale o Node 22 ou mais novo (https://nodejs.org) e rode a linha de novo.' ;; esac
  case "$(uname -m)" in x86_64|amd64) arq=x64 ;; aarch64|arm64) arq=arm64 ;; *) parar "o Node não tem versão pronta para $(uname -m)." 'instale o Node 22 ou mais novo pelo programa de pacotes do seu sistema e rode a linha de novo.' ;; esac
  if [ "$sistema" = linux ] && ! ldd --version 2>&1 | grep -qiE 'glibc|gnu libc|gnu c library'; then
    parar 'o Node oficial não roda neste Linux (musl, como o Alpine).' 'instale pelo sistema (no Alpine: "apk add nodejs npm git") e rode a linha de novo.'
  fi
  local motivo='O gemini-code precisa do Node 22 ou mais novo, e este computador não tem.'
  tem node && motivo="O gemini-code precisa do Node 22 ou mais novo, e o deste computador é o $(node -v 2>/dev/null </dev/null)."
  diz "$motivo"
  perguntar 'Baixo o oficial do nodejs.org (uns 50 MB), só para o gemini-code, em ~/.gemini-code-node?' \
    || parar 'sem o Node, ele não abre.' 'instale o Node 22 ou mais novo (https://nodejs.org) e rode a linha de novo, ou aceite o download (com "bash -s -- --sim" ele não pergunta).'
  passo 'Baixando o Node'
  local tmp soma nome dito
  tmp="$(mktemp -d)" || parar 'não consegui criar uma pasta temporária.' 'confira o espaço livre.'
  curl -fsSL --retry 3 "$NODE_ORIGEM/SHASUMS256.txt" -o "$tmp/somas" </dev/null || { rm -rf -- "${tmp:?}"; parar 'não consegui falar com o nodejs.org.' 'confira a internet e rode a linha de novo.'; }
  nome="$(grep -oE "node-v[0-9.]+-$sistema-$arq\.tar\.gz" "$tmp/somas" | head -n 1)"
  [ -n "$nome" ] || { rm -rf -- "${tmp:?}"; parar 'o nodejs.org não tem o Node para este computador.' 'instale o Node 22 ou mais novo e rode a linha de novo.'; }
  curl -fSL --retry 3 --progress-bar "$NODE_ORIGEM/$nome" -o "$tmp/node.tar.gz" </dev/null || { rm -rf -- "${tmp:?}"; parar 'o download do Node caiu no meio.' 'rode a linha de novo.'; }
  dito="$(grep -F "  $nome" "$tmp/somas" | cut -d' ' -f1)"
  if tem sha256sum; then soma="$(sha256sum "$tmp/node.tar.gz" | cut -d' ' -f1)"; else soma="$(shasum -a 256 "$tmp/node.tar.gz" | cut -d' ' -f1)"; fi
  if [ -z "$dito" ] || [ "$soma" != "$dito" ]; then rm -rf -- "${tmp:?}"; parar 'o Node chegou diferente do que o nodejs.org publicou (não usei).' 'rode a linha de novo; se repetir, a rede está mudando os downloads.'; fi
  mkdir -p "$tmp/node" && tar -xzf "$tmp/node.tar.gz" -C "$tmp/node" --strip-components 1 || { rm -rf -- "${tmp:?}"; parar 'não consegui abrir o pacote do Node.' 'confira o espaço livre e rode a linha de novo.'; }
  node_serve "$tmp/node/bin/node" || { rm -rf -- "${tmp:?}"; parar 'o Node baixado não abre neste sistema.' 'instale o Node 22 ou mais novo pelo sistema e rode a linha de novo.'; }
  [ -d "$CASA_NODE" ] && mv "$CASA_NODE" "$tmp/antigo"
  mv "$tmp/node" "$CASA_NODE" || { rm -rf -- "${tmp:?}"; parar "não consegui criar $CASA_NODE." 'confira a permissão da pasta.'; }
  rm -rf -- "${tmp:?}"
  NODE="$CASA_NODE/bin/node"
}

deixar_o_comando() {
  local dir="$HOME/.local/bin"
  mkdir -p "$dir" || parar "não consegui criar $dir." 'confira a permissão da pasta.'
  local atalho="$dir/gemini-code"
  if [ -e "$atalho" ] || [ -L "$atalho" ]; then
    grep -qs 'gemini-code' "$atalho" || parar "já existe outro programa em $atalho (não mexi nele)." 'mude o nome dele e rode a linha de novo.'
    rm -f -- "$atalho"
  fi
  # o Node do sistema pode mudar de lugar (nvm, atualização): vale o do PATH que servir, depois o achado agora
  cat >"$atalho" <<FIM
#!/bin/sh
# gemini-code: feito pelo instalar.sh
P='$(printf '%s' "$PASTA" | sed "s/'/'\\\\''/g")/bin/gemini-code.js'
N='$(printf '%s' "$NODE" | sed "s/'/'\\\\''/g")'
[ -x "\$N" ] || N=node
exec "\$N" "\$P" "\$@"
FIM
  chmod +x "$atalho"
  case ":$PATH:" in *":$dir:"*) return 0 ;; esac
  NOVO_TERMINAL=1
  local linha='export PATH="$HOME/.local/bin:$PATH" # gemini-code' arq
  for arq in "$HOME/.bashrc" "$HOME/.zshrc" "$HOME/.profile"; do
    # o do zsh é criado no Mac, onde ele é o padrão; os outros, só se já existirem (e o .profile sempre)
    case "$arq" in */.zshrc) [ -e "$arq" ] || [ "$(uname -s)" = Darwin ] || continue ;; */.bashrc) [ -e "$arq" ] || continue ;; esac
    grep -qsF '# gemini-code' "$arq" || printf '\n%s\n' "$linha" >>"$arq"
  done
}

instalar() {
  SIM=0
  NOVO_TERMINAL=0
  for a in "$@"; do case "$a" in --sim) SIM=1 ;; *) parar "não conheço a opção \"$a\"." 'use só --sim, ou nenhuma.' ;; esac; done
  [ -n "${HOME:-}" ] && [ -d "$HOME" ] || parar 'não sei qual é a sua pasta pessoal (HOME).' 'abra um terminal comum e rode a linha de novo.'
  PASTA="${GEMINI_CODE_PASTA:-$HOME/gemini-code}"
  CASA_NODE="$HOME/.gemini-code-node"

  if [ -n "${PREFIX:-}" ] && tem pkg; then
    # Termux: o "pkg upgrade" vem antes de instalar qualquer coisa (um pacote novo com uma biblioteca velha não abre)
    if ! tem git; then
      passo 'Atualizando o Termux e instalando o git'
      export DEBIAN_FRONTEND=noninteractive
      pkg upgrade -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold </dev/null || parar 'o Termux não conseguiu se atualizar.' 'confira a internet, rode "termux-change-repo", escolha outro servidor e rode a linha de novo.'
      pkg install -y git </dev/null || parar 'o git não instalou.' 'rode "termux-change-repo", escolha outro servidor e rode a linha de novo.'
    fi
    achar_node || true
    baixar_codigo
    bash "$PASTA/install.sh" || parar 'um passo do Termux falhou (a mensagem dele está acima).' 'rode a linha de novo: ela continua de onde parou.'
    return 0
  fi

  tem curl || parar 'falta o curl.' 'instale o curl pelo sistema e rode a linha de novo.'
  # no Mac sem as ferramentas de linha de comando, "git" existe, mas só abre uma janela pedindo para instalar
  { tem git && git --version >/dev/null 2>&1; } || parar 'falta o git, que baixa e atualiza o gemini-code.' "$(como_instalar_git)"
  achar_node || baixar_node
  diz "Node: $("$NODE" -v </dev/null) ($NODE)"
  baixar_codigo
  passo 'Instalando o que ele usa'
  local npm="${NODE%/*}/npm"
  [ -e "$npm" ] || npm="$(command -v npm || true)"
  if [ -z "$npm" ] || ! (cd "$PASTA" && PATH="${NODE%/*}:$PATH" "$npm" install --omit=dev --no-audit --no-fund --no-update-notifier --loglevel=error </dev/null); then
    diz 'Aviso: o npm install falhou. Só a conexão do celular com o PC (cowork) precisa dele; tudo o mais funciona.'
  fi
  deixar_o_comando
  local versao
  versao="$("$HOME/.local/bin/gemini-code" --version </dev/null 2>&1)" || parar "ele instalou, mas não abriu: $versao" 'rode a linha de novo; se repetir, mande essa mensagem em https://github.com/nejo27275-maker/Gemini-Code/issues'
  diz ''
  diz "Pronto: $versao"
  [ "$NOVO_TERMINAL" = 1 ] && diz 'Abra um terminal novo (ou rode: export PATH="$HOME/.local/bin:$PATH") e use:'
  diz '  gemini-code site --abrir     abre no navegador; na primeira vez ele pede a chave do Gemini (grátis)'
  diz '  gemini-code app atalho       põe um ícone no menu do computador'
  diz '  gemini-code atualizar        traz a versão nova'
}

instalar "$@"

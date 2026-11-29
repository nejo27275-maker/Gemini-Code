# Entrega v0.54.0 — instalar sem tropeço, atualizar com um comando e o aviso do que está quebrado

- **O que aconteceu:** o bloco de instalação colado no Termux foi engolido pelo `pkg` (as linhas de baixo nem rodaram),
  e o `pkg install` sem o `pkg upgrade` antes deixou o ffmpeg quebrado.
- **`gemini-code atualizar`** (`src/atualizar.js`):
  - busca só o ramo pedido e avança (`merge --ff-only`): funciona num clone raso de um ramo só;
  - mostra a versão de antes e a de depois, e os títulos do `CHANGELOG.md` entre as duas;
  - `--ramo NOME` troca de ramo; `--forcar` deixa igual ao GitHub, só depois da confirmação;
  - o git roda sem hooks e sem pedir senha; nomes de ramo que virariam opção são recusados.
- **Diagnóstico de mídia** (`src/diagnosticoMidia.js`): o ffmpeg, o ImageMagick e o app Termux:API são chamados de
  verdade, com prazo. Aparece no `doctor` (campo `midia`), no terminal ao abrir o `site` e no fim do `install.sh`.
- **`install.sh`:** `pkg upgrade` antes de tudo, nenhum comando lê o teclado, instala o ffmpeg e o ImageMagick sem
  parar se falharem, não troca o Node de quem já tem e aponta o comando para a pasta.
- **Porta em uso:** o `site` diz quando quem ocupa a porta é o próprio site, aberto em outra sessão (`ehOSite`).
- **Testes:** +14 (`atualizar.test.js` com git de verdade, `instalador.test.js` com o `install.sh` de verdade num
  Termux de mentira). Conferido que os testes pegam o problema: sem o `</dev/null`, o `pkg` falso engole a linha
  colada; sem a opção dos hooks, o hook plantado roda.
- **Não testado:** num Termux de verdade (o `pkg`, o `dpkg` e o `npm` dos testes são falsos).

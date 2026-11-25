# Entrega v0.74.0 — melhorar o pedido, tudo criptografado, a conversa encerrada e o site para hospedar de verdade

Guia para a pessoa: `docs/WEB.md` (as partes 1, 2, 6, 7 e 8).

## Melhorar o pedido (`src/site/publico/melhorar-nucleo.js`, `src/melhorarPedido.js`)

- **Um núcleo só** (UMD) para o site, o Node e a versão web:
  - `precisaMelhorar`: só pedidos de 12 a 2000 letras, com 3 palavras ou mais; nunca "ok", "continue", `/`, `@`,
    código colado ou um pedido já melhorado;
  - `INSTRUCAO`: reescrever sem responder; manter os fatos e os dados; em programação, código completo, com erros
    tratados, segurança e testes; num site, as seções, o visual e o celular; um pedido ofensivo, perigoso ou ilegal
    volta como veio;
  - `montarCorpo`: o pedido entre ⟦ ⟧ (os colchetes da pessoa saem), o pensamento mínimo por família
    (`pensamentoMinimo`), os `safetySettings`;
  - `lerMelhorado`: tira "Pedido melhorado:" (também em negrito), aspas e blocos; vazio, igual ou grande demais é
    "não melhorou";
  - `juntar` / `separar`: o original, a marca e o melhorado.
- **No Node** (`melhorar`): o modelo rápido da config, o endereço fixo, a chave no cabeçalho, `redirect: 'error'`, 15 s
  de prazo (com o "Parar" junto), resposta até 256 KB, sem repetir. Falhou: o original, com o motivo; sem o Gemini,
  `indisponivel`.
- **A config:** `melhorarPedido: true` e `gemini-code config set-melhorar on|off`.
- **O site:**
  - `/api/conversa` com `melhorar: true`: o estado `melhorando`, o evento `melhorado` (o texto, ou o motivo) e o texto
    juntado (o melhorado depois do que a pessoa escreveu, antes dos contextos da página);
  - `/api/historico`: `melhorarPadrao`, e cada fala com `melhorado`;
  - a exportação em Markdown leva o melhorado como nota.
- **A página do chat:** o botão ✨ (lembrado no `localStorage`), o "Melhorando o seu pedido…", e o "Pedido melhorado"
  fechado embaixo da fala.
- **O chat do terminal:** `/melhorar [on|off]`, o "✨ pedido melhorado" mostrado antes da resposta (pelo
  `paraTerminal`).
- **A versão web:** a caixa em Ajustes; na conversa e no criador de site (o pedido e as mudanças); "Parar" enquanto
  melhora devolve o pedido para a caixa.

## A conversa encerrada (`seguranca-nucleo.js`, `src/agent.js`)

- **As regras:**
  - pedir respeito uma vez, e encerrar se a ofensa continuar (ou se for grave);
  - nunca por um palavrão solto, uma crítica ou um desabafo, nem quando a pessoa parece estar em perigo (CVV 188).
- **A marca** `[ENCERRAR CONVERSA]`:
  - `encerrou`, `semMarcaEncerrar`;
  - `historicoEncerrado`: só a última fala da IA conta, nunca a da pessoa nem um pensamento;
  - `criarFiltroDeMarca`, para o texto que chega aos pedaços.
- **O agente:**
  - `RE_MARCAS` e o `filtrarMarcas` agora em todo modo (a marca nunca aparece, nem partida);
  - a resposta com a marca devolve `encerrada: true` e guarda a marca no fim da fala, sem hook Stop nem continuação;
  - fora dela, o texto vai como veio.
- **O site:**
  - 409 `encerrada` na conversa encerrada (também reaberta pela lista);
  - `encerrada` no `/api/historico` e na resposta.
- **As páginas:** o chat trava a caixa com o aviso e "Começar uma conversa nova"; a página de voz mostra o aviso.
- **O terminal:** recusa até `/nova` (o `/clear` também serve).
- **A versão web:** trava até "Nova conversa", também depois de recarregar.

## Tudo criptografado (a versão web, `criarCofre` no `web-nucleo.js`)

- **O envelope:** uma chave dos dados (AES-GCM 256) cifra a chave do Gemini e tudo da loja `dados`.
  - Ela fica cifrada pela `mestra` não exportável ou pela senha do app (PBKDF2-SHA256, 600 mil voltas, sal de 16
    bytes).
  - Aberta, é importada não exportável; os bytes crus são zerados.
- **A senha:**
  - `definirSenha` (8 ou mais; trocar pede a atual), `tirarSenha`, `destrancar`, `trancar`, `apagarTudo`;
  - mudar de modo grava numa transação só (`lote`).
- **A migração:** o cofre do v0.73.0 (a chave cifrada direto pela mestra) e os dados em texto passam a ficar cifrados
  sozinhos.
- **A página:**
  - a tela "App trancado" (sem as abas, sem nada na memória), com a espera a cada erro (até 30 s) e "Esqueci a senha"
    (dois toques);
  - o cartão "Senha do app" na aba Chave, "Trancar agora", e a trava sozinha depois de 15 minutos sem uso (nunca no
    meio de uma resposta).
- **No terminal (`testar`):** a linha "Criptografia do celular" (`ro.crypto.state` pelo `getprop` do sistema) e
  "Chave guardada" (com ou sem a chave de segurança).

## Hospedar de verdade (`src/webCommands.js`)

- **O exportar** leva `_headers`:
  - a CSP do app com `frame-ancestors 'none'`, o `X-Frame-Options` e o `COOP` só em `/` e `/index.html`;
  - a CSP da prévia só em `/previa.html`;
  - o `nosniff` e o `no-referrer` em tudo.
- **Também leva** o `.nojekyll` e um `README.md`. A prévia já trazia a CSP na meta.
- **O app** não roda dentro de outro site (`window.top !== window.self`), porque o GitHub Pages não manda cabeçalhos.
- **A publicação:** a pessoa aprovou um repositório público `nejo27275-maker.github.io` só com a pasta exportada.
  - O GitHub recusou que o app do Claude criasse o repositório ("Resource not accessible by integration").
  - Falta a pessoa criar o repositório vazio; o envio é um passo.

## Testes

- **`tests/melhorarEncerrar.test.js` (8):**
  - quando melhorar; a leitura do que volta; juntar e separar; o corpo do pedido;
  - o `melhorar` do Node (o endereço, a chave, as falhas, o prazo, o "Parar", o grande demais);
  - a regra e a marca (cortada em qualquer par de pontos, ela nunca aparece);
  - o agente (encerra, a marca no histórico, a normal intacta, o modo até terminar);
  - o site (o melhorado, os eventos, o histórico, a exportação) e a conversa encerrada (409, reaberta pela lista, a
    nova).
- **`tests/web.test.js` (+2):** o cofre novo (a chave dos dados, os dados cifrados, apagar a chave mantém os dados), a
  senha do app (a errada, trocar, tirar, as 600 mil voltas) e o `lote` com a migração do v0.73.0.
- **`tests/webNavegador.test.js` (+1, num Chromium):**
  - o melhorado vai junto;
  - a encerrada com a marca partida, também depois de recarregar;
  - tudo cifrado no IndexedDB;
  - a senha (a errada espera, a certa abre), "Trancar agora" e "Esqueci a senha".
- **`tests/ultraChavesNavegador.test.js` (+1, num Chromium):** o ✨ do chat, o melhorado no histórico, a encerrada
  depois de recarregar.
- **`tests/testeReal.test.js` (+1):** a criptografia do celular e a chave com ou sem senha.
- **`tests/chatTerminal.test.js` (+1, num pseudo-terminal):** a IA ofendida encerra, nada vai até o `/nova`, e a
  conversa nova começa do zero.
- **As suítes inteiras:** 1625 testes no Node 22, no Node 24 e no fuso de São Paulo: 1624 passam, 1 pulado (o da pasta
  sem permissão, que só vale fora do root), nenhuma falha. O Node 20 não estava disponível neste ambiente.
- **Ajustados:** `tests/web.test.js` (o exportar com os arquivos novos), `tests/webNavegador.test.js` (o Gemini de
  mentira responde o melhorador), `tests/testeReal.test.js` (as linhas novas) e `tests/design.test.js` (a versão do
  APK).

## O que os testes acharam durante o trabalho

- **O título em negrito** (`**Prompt melhorado:** ...`) não era limpo: ele ficava dentro do pedido.
- **Os prints:** uma conversa encerrada continuava travada numa segunda aba do mesmo site (o certo).

## Limites

- **A publicação** depende do repositório que a pessoa cria (o app do Claude não pode criar).
- **O Gemini de verdade** não foi testado: a rede deste ambiente não chega lá. O melhorador e a marca de encerrar
  dependem de o modelo seguir as instruções; o encerramento, depois da marca, é garantido pelo código.
- **Nada num celular:** o `getprop` e o Termux:API foram simulados.
- **A senha do app protege os dados guardados**, não o que já está aberto na tela; uma extensão maliciosa no navegador
  ainda poderia pegar a chave na hora do pedido.

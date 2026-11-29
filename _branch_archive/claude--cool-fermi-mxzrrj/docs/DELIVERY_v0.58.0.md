# Entrega v0.58.0 — proteção do celular

- **`src/protecao/`**:
  - `comum.js`: níveis (`perigo > atencao > info > ok`), nota (100 − 25 por perigo − 8 por atenção), leitores das
    saídas do Android, `conectarAparelho` (escolhe o alvo pedido, o `adbSerial`, o único conectado ou o 127.0.0.1) e
    `lerScript`. Todos os scripts de leitura são fixos, com seções `@@nome`.
  - `aparelho.js`: `SCRIPT_APARELHO` (getprop, settings, `dumpsys lock_settings`, o `su`), `avaliarAparelho`.
  - `apps.js`: `SCRIPT_APPS` (`pm list packages -3 -i`, `appops query-op ... allow`, os settings de acessibilidade,
    notificações, teclado e VPN, os papéis de SMS e tela inicial, `query-activities` do LAUNCHER, `dumpsys
    device_policy`), `lerAdministradores` (seção por recuo; o dono e o perfil só quando o bloco existe),
    `avaliarApp`, `planoNeutralizar`, `executarPassos` (um passo que falha não para os outros; há um caminho
    alternativo para notificações e para desativar), `desinstalar`, `abrirAdministradores` e `analisarApk`.
  - `avaliarApp`:
    - as combinações explicam os poderes de uma vez (sem repetir);
    - de fábrica só informa;
    - o confiável fica "ok", com a nota;
    - o Termux sempre fica "ok".
  - `planoNeutralizar`, nesta ordem:
    1. a acessibilidade (sem ela, o golpe não se defende);
    2. a sobreposição;
    3. as notificações;
    4. instalar apps, arquivos, gravar a tela, uso;
    5. o teclado, trocado antes;
    6. a VPN, com o bloqueio desligado antes;
    7. `force-stop`;
    8. `disable-user` (ou `suspend`).
  - `dns.js`: os perfis conferidos nas páginas oficiais.
    - `aplicarDns`, nesta ordem:
      1. lê o estado;
      2. testa o TLS na porta 853;
      3. grava o servidor e depois o modo;
      4. espera a validação do Android (`ValidatedPrivateDnsAddresses`);
      5. resolve `google.com` no aparelho pelo `ping`;
      6. se algo falhar, chama `voltar`.
    - No AdGuard, também confere `ad.doubleclick.net`.
  - `rede.js`: `SCRIPT_REDE` (`cmd wifi status/list-networks/list-scan-results`, `ip route get`, `ip neigh`,
    `ip -o addr`, VPN sempre ativa), o Termux:API sem adb, `testarPortal` (`generate_204`), `testarInterceptacao`
    (TLS a sites fixos: certificado, relógio) e `suspeitaArp`.
  - `golpes.js`: `analisarLink` (domínio registrável, marcas com os domínios oficiais, `temMarca`, governo `.gov.br`,
    alfabetos, trocas de letras, distância de edição, encurtadores, terminações, hospedagens abertas, APK),
    `consultarReputacao` (Cloudflare 1.1.1.2 por DoH JSON: `0.0.0.0` = bloqueado) e `verificarMensagem`.
  - `senha.js`: `forcaDaSenha` (comuns, enfeites, palavras comuns dentro, frases contadas por palavra, datas,
    sequências), `vezesVazada` (HIBP `range/` com `Add-Padding`) e `gerarSenha` (`crypto.randomInt`, sem caracteres
    ambíguos).
  - `index.js`: `verificarTudo`, as linhas do relatório, `neutralizar`/`remover`/`reativar`, `paraSocorro`, os
    confiáveis (`protecao.json`, gravação atômica, 0600) e `vigiar`.
    - `vigiar`: a linha de base é a primeira leitura. Ela reage a `mudancas`, age por `agirSozinha` e avisa uma vez
      quando perde o adb.
  - `guardiao.js`: as instruções e os iniciadores do aliado.
- **`src/config.js`:** `PROTECAO_PATH` em `PROTECTED_PATHS`.
- **`src/permissions.js`:** as regras da ferramenta `protecao` olham a ação como se escreve (`neutralizar com.x`,
  `dns_ligar familia`).
- **`src/tools/protecaoTools.js`** (sob demanda; preset `protecao: ['protecao', 'reversa']`).
- **`src/protecaoCommands.js`** e **`bin/gemini-code.js`:** os comandos `protecao`, `proteção`, `ciber`, `cyber`,
  `seguranca` e `segurança`. Não pedem a chave da IA. A mensagem pode chegar pelo stdin.
- **`install.sh`:** instala também o `android-tools` (o adb), numa linha à parte que não para a instalação se falhar
  (`tests/instalador.test.js` confere a ordem e o aviso).
- **`rede.js`:** num Android sem `cmd wifi status` (10 ou mais antigo), o Wi-Fi vem pelo Termux:API em vez de aparecer
  como "desligado".
- **Testes:** `tests/protecao.test.js` (35) e `tests/fixtures/celularFalso.js`. O celular de mentira fica atrás do adb
  falso. Os stubs `pm`, `appops`, `settings`, `dumpsys`, `cmd`, `ime`, `am`, `ip`, `ping`, `getprop` e `stat` guardam
  estado numa pasta e anotam cada comando que o aparelho executou.
- **Não verificado:** um celular de verdade. Os formatos de saída seguem o AOSP, e um fabricante pode mudar alguns.
  Também não foram verificados a consulta real à Cloudflare e ao HIBP (a rede daqui bloqueia esses endereços) e o
  `termux-wifi-scaninfo` com o campo `capabilities`.

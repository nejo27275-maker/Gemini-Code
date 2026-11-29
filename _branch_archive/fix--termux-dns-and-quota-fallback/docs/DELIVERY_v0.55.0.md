# Entrega v0.55.0 — WhatsApp, ligação e SMS; e o controle do video game

- **Telefone** (`src/telefone.js`, ferramenta `telefone`, comando `gemini-code telefone`, aliada "secretaria"):
  - o padrão é o link que abre o app com tudo pronto (`wa.me`, `tel:`, `sms:`, `mailto:`); quem envia é a pessoa;
  - o "direto" (ligação e SMS pelo Termux:API) pergunta sempre, e emergência/0800 só abrem no discador;
  - os números passam por `lerNumero` (DDD que existe, nada de `*`/`#`);
  - a agenda é lida no aparelho: com vários contatos a pessoa escolhe, e o modelo só sabe do escolhido.
- **Video game** (`src/jogo.js`, ferramenta `jogo`, comando `gemini-code jogo`, aliado "gamer"):
  - RetroArch pelos comandos de rede dele (UDP): confere que ele responde antes de mandar, e "pausar" olha o estado;
  - botões de um controle no Android pelo adb (`input gamepad keyevent`), em sequência com limite;
  - ligar pela rede (Wake-on-LAN) só os aparelhos cadastrados;
  - os endereços vêm do config (IP da própria rede); o modelo não escolhe para onde os pacotes vão;
  - PlayStation, Xbox e Switch: a ferramenta diz que não dá.
- **O botão da página** (`src/abrirNaPagina.js`): no site, quem abre o app é o toque da pessoa (o Termux em segundo
  plano não pode abrir outro app no Android 10+). Só `https`, `tel:`, `sms:` e `mailto:`, conferidos no servidor e na
  página; no máximo 5 por resposta. O "compartilhar" das redes usa o mesmo.
- **Peças novas:** `src/termuxApi.js` (comandos do Termux:API: programa confiável, prazo, pedido de permissão) e
  `src/processoComPrazo.js`.
- **Regras:** as duas ferramentas são sob demanda, nunca rodam numa rotina nem para um convidado, e cada ação pergunta
  antes (o direto e o que perde progresso, sempre).
- **Incluído do GitHub:** os dois commits de 9/11 (mídia trocada depois do registro não é servida) estão por baixo
  desta versão e nas regras do `AGENTS.md`.
- **Testes:** +27 (`telefone.test.js`, `jogo.test.js` e dois no `siteUnico.test.js`, um deles num Chromium de verdade).
- **Não testado:** num celular, num RetroArch, num aparelho Android e num PC de verdade.

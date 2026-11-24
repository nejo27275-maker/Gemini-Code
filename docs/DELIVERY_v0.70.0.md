# Entrega v0.70.0 — o painel da manhã ("Meu dia")

## O tempo (`src/tempo.js`, `POST /api/tempo`)

- **`criarTempo({ http, agora })`:** a previsão de uma capital da lista `CIDADES` das automações.
  - Outra cidade é erro, sem pedido nenhum.
  - Só o endereço fixo `api.open-meteo.com`, pelo `httpPadrao` do nó "http" (que usa `fetchComDnsFixado`), com prazo.
  - Cache de 30 minutos por cidade.
  - O serviço recusou o código do tempo (HTTP 400)? Pede de novo sem ele.
- **`enderecoDaPrevisao`:**
  - a latitude e a longitude com 2 casas;
  - hoje e amanhã: `weather_code`, a máxima, a mínima e a chance de chuva;
  - `timezone=auto`.
- **`lerPrevisao`:**
  - cada número conferido numa faixa que faz sentido; fora dela, "sem dado" (nunca o texto da resposta);
  - hoje sem nenhuma temperatura que preste é erro;
  - o código do tempo vira palavras (a tabela da OMM: céu limpo, nublado, garoa, chuva, pancadas, trovoadas...).
- **A rota:**
  - sem `cidade`, devolve a lista das capitais;
  - com uma cidade, devolve a previsão;
  - uma cidade fora da lista é 400; sem conexão, 502 com o motivo.

## A página "Meu dia"

- **O banner do próximo compromisso:** "Agora: ..." (o que está acontecendo, e o próximo depois) ou "Daqui a X: ...".
  A conta usa `Date.now` do aparelho, a cada 30 s.
- **"Ouvir o meu dia":**
  - o texto é montado na página: a saudação pela hora, os compromissos que faltam, as tarefas atrasadas e as de
    hoje, os e-mails não lidos, o tempo e o versículo;
  - quem fala é a voz do navegador (`comum.js` `falar`);
  - o mesmo botão para a fala.
- **O tempo:** a escolha da capital fica no `localStorage` (`gc-dia-cidade`). Mostra hoje e amanhã.
- **O versículo:** vem de `/api/biblia/estado` e fica escondido sem uma tradução instalada.
- **Os e-mails:**
  - o título mostra o número da caixa de entrada toda;
  - a lista mostra a Principal (`in:inbox category:primary`);
  - sem nenhum na Principal, mostra a caixa de entrada (`onde: 'entrada'`).
- **O cache do `dia`:**
  - 60 s, por dia, serviços e conta;
  - nunca guarda uma leitura com erro;
  - `forcar: true` (o ↻) lê de novo;
  - um novo "Conectar" limpa o guardado.

## Robustez

- **`buscarEmails`:** um e-mail apagado entre a lista e a leitura (404) fica de fora. Outro erro continua sendo erro
  (`criarApi` marca o 404 com `status`).
- **A página de retorno do entrar** fala do gemini-code (o Termux ou a página "Meu dia").
- **O `estado` do adb** mostra o nome do app conhecido junto do pacote.
- **`tests/google.test.js`:** o teste das Tarefas tinha a data do relógio de verdade (falharia depois de 21/11/2026).
  Agora usa uma data fixa.

## Testes

- **`tests/tempo.test.js` (5):**
  - o endereço;
  - a resposta (os números conferidos e os códigos);
  - só as capitais e o cache;
  - o 400 sem o código, sem rede e a resposta estragada;
  - a rota do site.
- **`tests/meuDia.test.js` (+3):**
  - o cache do dia (sem pedido novo, o `forcar`, nada guardado com erro);
  - a caixa de entrada quando a Principal está vazia;
  - o e-mail apagado no meio da leitura.
- **`tests/diaNavegador.test.js`:**
  - o relógio fixo ao meio-dia;
  - o banner;
  - o tempo (a escolha e a cidade guardada depois de recarregar);
  - o versículo;
  - o "Ouvir" (a fala de mentira guarda o texto) e o "Parar de falar".
- **Ajustados:**
  - `tests/adbTools.test.js`: o nome no `estado`;
  - `tests/design.test.js`: a versão do APK;
  - `tests/diaNavegador.test.js`: depois de recarregar, a espera olha a página nova (uma marca na antiga). Sem
    isso, o teste falhou uma vez no fuso de São Paulo, lendo a página que ainda estava saindo.

## O ambiente desta entrega

O ambiente foi trocado no meio do trabalho:
- **A sandbox:** sem o bubblewrap do sistema, os testes dela rodaram com um bubblewrap compilado do código-fonte
  oficial (github.com/containers/bubblewrap), em `/opt/sbxbin`.
- **O `ws` dos testes do cowork:** veio do que o Playwright traz embutido.
- **O Node 20 não estava disponível.** As suítes rodaram no Node 22, no Node 24 e no fuso de São Paulo.

## Limites

- **O Open-Meteo e o Google de verdade:** não foram testados (a rede deste ambiente bloqueia os dois).
- **A voz:** depende das vozes do aparelho. No teste, a fala é de mentira (guarda o texto).

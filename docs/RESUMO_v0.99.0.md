# Gemini Code v0.99.0 — resumo

## O bichinho companheiro (Tuim)

- `gemini-code bichinho` (ou `tuim`, ou `companheiro`) abre a página `/bichinho`, no celular e na versão web.
- Você escolhe os dois nomes: o da IA que te acompanha ("Mestre Supremo", o padrão) e o do bichinho ("Tuim").
- Ele nunca morre e nunca adoece: toda medida tem um piso, e o pior que acontece é ele ficar triste.
- O desenho é montado por partes: 556 416 combinações (mais de 500 mil, não infinitas). Ele muda com o assunto da conversa (22 temas).
- Tudo fica só no seu navegador, e o tempo passa pelo relógio do aparelho. Um código (`tuim1.…`) leva o bichinho para outro aparelho sem passar por servidor nenhum.

## Chamar pelo nome

- Com "Chamar pelo nome" ligado, ele responde quando a frase começa com o nome da IA.
- Não é uma palavra de ativação do sistema: a página precisa estar aberta e a tela ligada. Quem ouve é o reconhecimento de voz do Chrome, que usa o serviço online do Google (a voz não fica no aparelho).

## Figurinhas e reações

- 20 figurinhas nossas (o Tuim em poses), nada do WhatsApp. A IA pode mandar uma (`[figurinha:parabens]`), e você manda pela grade ao lado da caixa de mensagem.
- "Reagir" põe uma das 8 reações embaixo de uma resposta. Ela fica guardada só neste navegador, presa à resposta (pelo conteúdo dela), e volta no lugar certo ao reabrir a conversa, mesmo quando uma pergunta de permissão dividiu a resposta em dois balões.

## Versão web

- O modo voz (`/voz`: a esfera, o holograma, a voz do navegador) e o modo até terminar funcionam no navegador.
- As marcas do modo até terminar, a instrução e os tetos são um núcleo só (`ate-terminar-nucleo.js`), igual no terminal e no navegador.

## CI

- O passo "Source ZIP" lê a versão do `package.json` (antes estava escrita no arquivo e quebrou com a versão nova) e põe este resumo junto quando ele existe.

## Inclui

- O `main` com a 0.97.0, a 0.98.0 e a 0.98.1 (o suporte ao Gemini 4 Hydrogen).
- Nenhum teste foi removido ou enfraquecido.

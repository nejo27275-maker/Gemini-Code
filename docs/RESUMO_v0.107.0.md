# Gemini Code v0.107.0 — resumo

## A IA que aprende com você

- **Ela anota sozinha** o que você ensina, corrige ou prefere, e usa na próxima conversa. Embaixo da resposta: "💡 Aprendi: …", com Desfazer.
- **O que não soube, ela estuda** na Wikipédia, faz uma prova sem e com as anotações, e só guarda se acertou mais com elas.
- **Tudo à vista** na página "O que eu aprendi" e em `gemini-code aprender`: corrigir, desfazer, apagar, desligar.
- **Não é uma AGI,** e o modelo não é treinado de novo: são anotações que ele lê antes de responder. Ela não muda o próprio código nem as suas permissões.
- **Testado com uma IA de mentira:** o caminho todo funciona; quanto ela melhora com você, ninguém mediu ainda.

## O app do Android e o widget

- **O app (APK)** tem o chat com as conversas guardadas, os modos (Normal, Medicina e Cyber), o Ultra e as outras páginas, sem precisar do Termux.
- **O widget** pergunta e responde na tela inicial. A próxima pergunta continua a conversa, e a seta abre a mesma conversa no app.
- **Testado num Android 13 emulado,** com um Gemini de mentira. Num celular de verdade, ainda não.

## Todos os modelos para escolher

- **O botão no topo do chat** diz quem responde e abre a lista inteira. São duas escolhas: uma para o Normal e outra para o Ultra.
- **Os modelos:** os da sua chave do Gemini e os de 47 IAs com a chave de cada uma (eram 7). No aparelho, também os locais.
- **No terminal:** `gemini-code modelos`, ou `/modelos` no chat.
- **Um modelo que não aceita alguma coisa** (ferramentas, foto, instrução do sistema) responde sem aquilo, com um aviso quando isso muda a resposta.
- **Nenhuma das 47 foi testada com uma chave de verdade.** `gemini-code ia testar` confere a sua sem gastar crédito.

## A escrita

- **O que a IA escreve:** contas de verdade (frações, raízes, potências), listas dentro de listas, tabelas e código no lugar certo, sem os sinais piscando. Dinheiro continua dinheiro. No terminal, a mesma leitura, com cores.
- **"Corrigir a escrita"** conserta acentos, vírgulas e ortografia, mostra o que mudou e desfaz. Nunca muda número, link, código nem o sentido.
- **A caixa do chat:** o corretor do teclado funciona nela, o rascunho volta depois de recarregar, e o que você escreve com a IA respondendo vai em seguida.
- **Os comandos com "/"** (`/modelos`, `/ultra`, `/nova`, `/estudo`...) funcionam no chat do site. Antes iam para a IA como texto.

## Mais rápida

Medido na versão web contra a v0.106.0 publicada, com um Gemini de mentira que responde em 300 ms e uma rede simulada de 150 ms. O tempo do Google de verdade não foi medido.

| | v0.106.0 | v0.107.0 |
|---|---|---|
| Da mensagem enviada à primeira palavra | 1,0 s | 0,55 s |
| Nas mensagens seguintes | 0,7 s | 0,53 s |
| O site pronto para usar, na primeira visita | 5,2 s | 1,5 s |
| O site pronto para usar, nas outras | 4,3 s | 0,05 s |

- **Como:** a pergunta vai direto, sem um pedido antes para melhorá-la; um pedido simples pensa pouco; a conexão abre quando você começa a escrever; e o site abre pela cópia do aparelho.
- **A voz** começa na primeira frase pronta.

## Com mais informação

- A resposta primeiro, e depois o porquê, os números, um exemplo, os passos e os cuidados.
- O tamanho no topo do chat (curta, na medida, completa) e os botões "Mais detalhes", "Dê um exemplo", "Mais simples" e "Resuma".
- Embaixo de cada resposta, quanto demorou, quem respondeu e os tokens.

## Testes

- Testes que esperavam o comportamento antigo foram mudados para o novo: a pergunta com um pedido só, o cache do site, a caixa "IA" do chat (agora um botão que abre a lista) e a câmera do app (que agora usa a internet para o chat; as classes da câmera continuam sem rede). Nenhum foi desligado.

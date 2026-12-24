# Aprender sozinha — v0.107.0

A IA anota, sem você pedir, o que você ensina, do que você gosta e o que deu errado, e usa na próxima conversa. O que não
sabe, ela pode estudar na Wikipédia e só guarda se passar numa prova. Tudo fica à vista, para corrigir, desfazer ou
apagar.

**Isto não é uma inteligência artificial geral (AGI).** Ninguém tem uma AGI hoje, e o modelo que responde continua o
mesmo: ele não é treinado de novo. O que aprende é o gemini-code, que guarda anotações e entrega ao modelo as que servem a
cada pedido. Ele também não muda o próprio código, as regras de segurança nem as suas permissões.

## Usar

- **No chat (celular, computador, versão web e app):** converse normalmente. Embaixo da resposta aparece "💡 Aprendi: …",
  com **Desfazer** e **Ver tudo**.
- **A página "O que eu aprendi"** (no menu do chat, ou `/aprendizado`): ver tudo, ensinar, pedir um estudo, corrigir,
  parar, desfazer, apagar, levar para outro aparelho e desligar.
- **No terminal:**

```bash
gemini-code aprender                       # o que ela sabe, com o código de cada anotação
gemini-code aprender que a loja fecha às segundas
gemini-code aprender estudar vulcões       # lê, anota, faz a prova e só guarda se aprendeu
gemini-code aprender desfazer              # a última mudança (ou: desfazer CÓDIGO)
gemini-code aprender sozinha on            # estuda sozinha o que não soube (perguntar | off)
gemini-code aprender ajuda
```

No chat (do terminal ou do site), `/aprender` aceita as mesmas palavras.

## O que ela anota

| Tipo | Exemplo | Quando vai com o pedido |
|---|---|---|
| Seu jeito | "Responder em tópicos curtos" | sempre |
| Neste aparelho | "Instalar pacote aqui precisa de `pkg`, não de `apt`" | sempre que ela tem ferramentas |
| Sobre você | "A loja fecha às segundas" | quando a pergunta tem a ver |
| Correção | "O relatório mensal vai em PDF, não em Word" | quando a pergunta tem a ver |
| Receita | os passos de um trabalho que deu certo | quando você pede algo parecido |
| Estudo | os fatos principais de um assunto, com a fonte | quando a pergunta tem a ver |

- **Só anota com a prova.** Cada lição precisa do pedaço exato do que **você** escreveu, ou do comando que deu certo. Uma
  página, um arquivo ou um e-mail que ela leu não ensina nada: assim um texto de fora não planta uma instrução.
- **Quase sempre não custa nada.** O aparelho decide sozinho se a conversa trouxe algo a aprender (você ensinou, corrigiu
  ou disse como quer a resposta; um comando falhou e outro deu certo; um trabalho de vários passos terminou). Só então vai
  mais um pedido curto à IA, depois da resposta, no máximo 30 por dia. Numa lista de 46 pedidos comuns, nenhum gastou esse
  pedido (`tests/aprender.test.js`).
- **O que você manda lembrar fica guardado na hora,** do jeito que você escreveu, mesmo sem internet.

## Como ela se corrige

- Se você corrige uma resposta, a anotação usada nela perde ponto. A que errou duas vezes, e mais do que acertou, **para
  sozinha**, e o chat avisa, com "Voltar a usar".
- Uma lição que contradiz outra toma o lugar dela, e "Desfazer" traz a antiga de volta.
- Com 300 anotações, a menos útil sai para entrar outra.

## Estudar o que não soube

1. A resposta foi "não sei"? O chat oferece: **"Posso estudar na Wikipédia e guardar o que aprender?"**. Com **Sempre fazer
   isso**, ela estuda sozinha quando você para de conversar, até 3 assuntos por dia.
2. Ela lê até dois artigos em português (em inglês, só quando não acha nenhum em português) e anota os fatos principais,
   no máximo 10.
3. Ela escreve uma prova de 5 perguntas e responde duas vezes: sem as anotações e com elas.
4. **Só guarda se aprendeu:** acertar pelo menos 80% com as anotações e mais do que sem elas. Senão, ela diz por quê e não
   guarda nada. O resultado aparece com a nota de antes, a de depois e o link da fonte.

A prova mede se as anotações ajudam o modelo a responder o que está na fonte. Ela não prova que a Wikipédia está certa.

## O que ela nunca guarda

- senha, chave, token, documento, cartão ou número de conta, nem se você pedir (para chaves existe o cofre:
  `docs/SEGREDOS.md`);
- o que mexe em permissão ou segurança ("apague sem perguntar"): isso é nos ajustes, com a sua confirmação;
- endereços de internet;
- saúde, religião, política, vida íntima, endereço e contato, a não ser que você mande lembrar.

## Para onde vai o que você escreve

- **A anotação e o estudo usam a mesma IA que já responde às suas conversas.** Nenhuma outra empresa recebe o texto. Com o
  modo solo ligado ou com um modelo do aparelho (Ollama, llama.cpp), ela não faz esse pedido a mais: guarda só o que você
  manda lembrar.
- **A Wikipédia recebe só o assunto do estudo,** sem cookie e sem nada seu.
- **Onde fica:** no aparelho, em `~/.gemini-code/aprendizado/` (as ferramentas da IA não leem nem escrevem nessa pasta); na
  versão web e no app, no próprio navegador, cifrado. "Baixar um arquivo" leva as anotações para outro aparelho.
- A conversa guardada não tem as anotações: elas vão com o pedido e saem.

## Onde ela não anota

- com um aliado (cada um tem a memória dele), numa sessão de convidado, em rotinas, no `run`, em subagentes e no modo zap;
- no modo medicina e numa mensagem com uma chave: usa o que já sabe e não anota;
- pelo widget e pela conversa por voz do terminal: usa o que já sabe, e não anota porque ali ninguém veria o aviso;
- pelas páginas do xadrez, do estudo, do treino e das outras. No aparelho, ela usa ali o que já sabe; na versão web, as
  anotações valem no chat, no modo voz e no widget do app.

## O que foi testado, e o que não

- Os testes (`tests/aprender*.test.js` e a versão web em `tests/webNavegador.test.js`) usam uma IA e uma Wikipédia de
  mentira. Eles provam o caminho inteiro: anotar com a prova, guardar, usar na pergunta certa, parar a que atrapalha,
  estudar e recusar o que não pode.
- **Quanto ela melhora com você ninguém mediu ainda.** A página mostra os seus números: quantas anotações foram usadas e
  quantas ajudaram.

Para quem mexe no código: as regras ficam em `src/site/publico/aprender-nucleo.js` (o mesmo arquivo nas páginas, na versão
web e no Node). `src/aprender.js` e `src/web/publico/web-aprender.js` só dizem onde guardar, com quem falar e como buscar.

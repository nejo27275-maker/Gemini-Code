# A IA pesquisa na internet, com as fontes (v0.112.0)

O agente do terminal, do celular e do computador procura na internet o que muda com o tempo (preço, notícia, versão, o
tempo) e o que ele não sabe ao certo, e mostra de onde veio.

```bash
gemini-code chat
você> quanto está o dólar?
você> vai chover amanhã em Campinas?
você> pesquise as notícias de economia de hoje
```

Funciona também **sem a chave do Gemini**, com qualquer IA que você usar: as fontes abertas não têm chave nem custo.

## De onde vem cada resposta

| Você pergunta | Quem responde | O que é enviado |
|---|---|---|
| dólar, euro e outras moedas; "100 dólares em reais" | Banco Central (PTAX) | a moeda e as datas |
| Selic, CDI, IPCA, INPC, poupança, salário mínimo, desemprego | Banco Central (séries); IBGE, quando o Banco Central não tem | o número da série |
| bitcoin e outras criptomoedas | Mercado Bitcoin | a sigla da moeda |
| o tempo numa cidade | Open-Meteo | o nome da cidade, ou a latitude e a longitude dela |
| a hora numa cidade ou num país | o relógio do aparelho, nas mais conhecidas; Open-Meteo nas outras | nada; ou o nome da cidade |
| a última versão de um programa e até quando tem suporte | endoflife.date | o nome do programa |
| a versão de um pacote | npm, PyPI, crates.io, RubyGems, Packagist, Go, NuGet, pub.dev, Hex, Maven | o nome do pacote |
| um CEP | ViaCEP | o CEP |
| código e erros | Stack Overflow e Wikipédia | o texto da busca |
| notícias | Agência Brasil, IBGE, Hacker News e os acontecimentos do dia na Wikipédia em inglês | o texto da busca (à Agência Brasil, só o nome do canal) |
| o resto | Google, com a sua chave; sem ela, Wikipédia, IBGE e Agência Brasil | o texto da busca |

- **Os números, o tempo, a hora, as versões e o CEP** saem direto da fonte certa, exatos, sem passar pelo Google.
- **As cidades** podem vir do jeito que se fala: "Nova York", "Rio", "BH", "Floripa", "SP", "Japão". O gemini-code já sabe onde ficam as mais
  conhecidas; o serviço de cidades conhece as outras, e "Santa Cruz, RN" escolhe a do estado certo.
- **O Stack Overflow** mostra primeiro as respostas com mais votos, entre as perguntas que falam do assunto.
- **O Google** só responde quando a sua chave do Gemini tem a pesquisa. A chave grátis não tem nos modelos novos; a paga tem uma
  franquia por mês e depois cobra ([os preços](https://ai.google.dev/gemini-api/docs/pricing)). Se a chave não tiver, a busca segue
  pelas fontes abertas, e o Google só é tentado de novo no dia seguinte.

## Uma pergunta, um pedido só

Antes, "quanto está o dólar?" gastava dois pedidos à IA: um para ela pedir a busca e outro para responder. Agora o gemini-code
reconhece a pergunta no aparelho, busca primeiro e manda o dado junto: a IA responde de primeira. Vale para cotação, tempo, hora,
versão, CEP e as notícias do dia, e só quando a mensagem é só isso; o resto fica com a IA, que leu a conversa. Se a fonte demorar mais de
4 segundos, a mensagem vai sem o dado.

## As fontes embaixo da resposta

No site, cada fonte é um link embaixo da resposta; no terminal, uma lista com o endereço. A IA é instruída a dizer o nome da fonte e a
data, e a dizer que não achou em vez de completar de cabeça.

Os links do Google só aparecem na hora: os [termos dele](https://ai.google.dev/gemini-api/terms) não deixam guardar os endereços nem
coletá-los. Numa conversa reaberta ficam os nomes das fontes e o que foi pesquisado.

## O que sai do aparelho

- **Só o que está na tabela,** e só para esses endereços, que são fixos. Nenhum outro site recebe nada.
- **Uma chave ou senha no meio da busca** impede o envio.
- **Com uma IA que roda no aparelho** (Ollama, llama.cpp), a primeira busca pergunta antes. No modo solo, não há busca.
- **O que volta é texto de terceiros:** entra limpo, com tamanho limitado e marcado como dados. Uma ordem escrita numa página não vale.
- **No máximo 6 buscas por pedido,** contando as dos ajudantes; a mesma busca não vai duas vezes.

```bash
gemini-code config set-pesquisa abertas   # só as fontes abertas, sem usar a sua chave
gemini-code config set-pesquisa off       # sem busca nenhuma
gemini-code config set-pesquisa on        # o padrão
```

## Na versão web

O chat da versão web usa a pesquisa do Google quando a sua chave tem; as fontes abertas ainda não estão lá.

## O que foi conferido, e o que não foi

- **As fontes abertas** foram consultadas de verdade, da máquina do GitHub: mais de 50 perguntas de todos os tipos, e o resultado comparado
  com outra fonte quando havia (`scripts/conferir-fontes.js`, no workflow "Fontes da pesquisa"). A conferência se repete quando a busca muda.
- **A pesquisa do Google** só foi testada com um Google de mentira: nenhuma chave de verdade foi usada aqui.
- **Não há placar de futebol ao vivo:** não achei uma fonte oficial e gratuita.
- **A Wikipédia e o Stack Overflow** podem estar errados ou velhos, e uma busca pode não achar. Para algo importante, abra a fonte.

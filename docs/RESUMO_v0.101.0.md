# Gemini Code v0.101.0 — resumo

## Na versão web (Vercel)

- **A Bíblia (`/biblia`):** ler, ouvir, buscar, o versículo do dia, o plano de leitura e os favoritos, com o mesmo código do celular. A página dá o link da Bíblia Livre (CC BY 4.0) no eBible.org; você baixa e escolhe o arquivo, que é lido no próprio navegador (o ZIP aberto sem biblioteca de fora, com cada número conferido e o CRC-32) e guardado cifrado. Outra tradução que você tenha o direito de usar entra do mesmo jeito, com "licença não informada". A IA lê o capítulo aberto e usa só a ferramenta `biblia`; a do plano nunca vem para o navegador.
- **Fotos no chat:** pelo clipe, colando ou arrastando, até 10 por mensagem. O navegador desenha cada foto de novo (no máximo 2048 px e 4 MB) antes de ela sair do aparelho: o EXIF (o lugar, o aparelho, a data) fica para trás. O tipo vem dos bytes: vídeo, áudio, texto e foto estragada são recusados com o motivo. As fotos ficam cifradas neste navegador e voltam ao recarregar; apagar a conversa apaga as fotos dela.
- **Mudar uma foto com IA:** a IA chama `criar_imagem` com os nomes das fotos (até 3); a pergunta mostra a foto, o modelo, o tamanho e o preço antes de qualquer pedido. A sua foto fica como está. A imagem criada ganha um nome que não se repete na conversa, e a IA pode mudar essa também.

## No celular

- Com mais de uma tradução da Bíblia, o leitor ganhou a escolha da tradução.
- Cada versículo é um alvo de toque de pelo menos 24 px em qualquer tamanho de letra.

## Ainda só no gemini-code do celular

- "Meu dia", Automações, Chaves, Plugins, as outras IAs, vídeo e áudio no chat e as ferramentas do aparelho (comandos, arquivos, `adb`, telefone, câmera). O `CHANGELOG.md` diz por quê.

## Inclui

- Testes num Chromium de verdade para a Bíblia, as fotos e mudar uma foto, e a auditoria das páginas (contraste, alvos de toque, nomes, teclado) na Bíblia da versão web.
- Nenhum teste foi removido ou enfraquecido.

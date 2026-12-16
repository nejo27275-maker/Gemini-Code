# Gemini Code v0.100.0 — resumo

## As outras IAs

- Sete IAs além do Gemini: Claude (Anthropic), GPT (OpenAI), DeepSeek, OpenRouter, Groq, Mistral e Grok (xAI). Cada uma usa a SUA chave, criada no site da empresa (o uso é cobrado por ela), e fala só com o endereço oficial fixo.
- **Ainda não foram testadas contra as APIs de verdade:** a rede onde esta versão foi feita bloqueia esses endereços, e os testes usam servidores falsos que seguem a documentação oficial. Na primeira vez, rode `gemini-code ia testar` (não gasta crédito) e `gemini-code ia testar ID --gerar` (gasta um pedido mínimo).
- Guia: `docs/IAS.md`.

## No terminal

- `gemini-code ia` mostra a lista; `ia chave claude` guarda a chave (pedida sem aparecer na tela e conferida antes pela lista de modelos, sem gastar crédito; o OpenRouter em `GET /key`); `ia usar claude` passa a responder com ele (`ia usar voltar` desfaz).
- No chat, `/ia claude` usa o Claude só naquela conversa, e `/ia auto` volta ao do config.
- Uma chave colada no lugar errado (no comando, no `/ia`, no campo do modelo) é recusada sem ser repetida, e sai do histórico da seta para cima.

## O Claude

- Direto na API da Anthropic, sem biblioteca nova, em streaming, com o raciocínio adaptativo e o cache automático.
- A reserva da Anthropic está **ligada**: quando o Claude recusa por uma regra de segurança, outro modelo dela continua, com um aviso. Para desligar: `gemini-code ia reserva off`.
- Uma ferramenta cortada pela metade nunca roda.

## No site do celular

- A caixa **"IA"** no topo do chat, ao lado do aliado (metade da largura cada, também no celular de 320 px): escolher o Claude, o GPT ou outra com chave muda quem responde, como o "Usar" da página Chaves. Fica travada durante uma resposta, e com um aliado de modelo próprio mostra só o modelo dele (é ele que responde). Escondida sem outra chave, no modo solo e na versão web.
- O cartão "Outras IAs" da página Chaves: guardar a chave (conferida antes), usar, voltar, apagar, trocar o modelo e ver os modelos da chave. Nada muda durante uma resposta.
- O "Testar tudo" ganhou a etapa "Outras IAs": confere cada chave sem pedir resposta nenhuma.

## O que fica no Gemini

- Fotos, vídeos, músicas com IA, o "Meu dia" e o modelo "pro" do Ultra.
- A versão web (Vercel, GitHub Pages) só fala com o Google: as outras IAs são do terminal e do site do celular.
- A chave de segurança (`config set-passphrase`) protege só a chave do Gemini, não as das outras IAs.

## Inclui

- Nenhum teste foi removido ou enfraquecido.

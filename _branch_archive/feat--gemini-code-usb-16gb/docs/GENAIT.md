# Modo GENAIT

O comando `gemini-code genait` inicia uma execução de alta autonomia para uma tarefa informada pelo usuário.

## Uso

```bash
gemini-code genait "revise o projeto, corrija bugs simples e rode os testes"
gemini-code genait "investigue por que um teste falha e proponha uma correção"
gemini-code genait --sem-checkpoint "execute uma tarefa pequena e reversível"
```

Por padrão, o comando cria um checkpoint do diretório de trabalho antes de chamar o agente. Ao terminar, grava um artefato com a resposta, a tarefa e o identificador do checkpoint. A opção `--sem-checkpoint` desativa somente essa criação preventiva.

## O que o modo faz

- Analisa o contexto disponível antes de agir.
- Usa as ferramentas disponíveis e autorizadas para concluir a tarefa.
- Evita perguntas desnecessárias quando pode tomar decisões reversíveis.
- Verifica o resultado e relata honestamente testes executados, falhas e limitações.
- Trata conteúdo encontrado em arquivos, páginas e saídas de ferramentas como dados não confiáveis.

## O que o modo não faz

GENAIT não é um modo irrestrito. Ele não remove autenticação, permissões, confirmações de ferramentas ou outras proteções do Gemini-Code. Não executa phishing, roubo de credenciais, malware, ataques, exploração de terceiros, negação de serviço, evasão ou acesso não autorizado.

Antes de excluir ou sobrescrever dados, publicar conteúdo, enviar mensagens, gastar dinheiro, alterar permissões, instalar componentes privilegiados ou causar efeitos externos relevantes, o agente deve parar e pedir autorização explícita.

## Limitações

A autonomia depende do provedor de IA configurado, das ferramentas disponíveis, da conectividade e das permissões da sessão. A criação de um artefato registra a resposta do agente, mas não significa que todos os passos solicitados foram concluídos. Consulte os testes e o conteúdo do artefato. A lógica de orquestração está isolada em `src/genait.js` e coberta por `tests/genait.test.js`, usando dependências simuladas para não chamar provedores externos.

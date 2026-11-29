---
name: protecao-recuperacao-projetos
description: Ajuda a proteger alterações em projetos usando Git, checkpoints e backups existentes, e orienta recuperação com validação antes de restaurar.
version: 1.0.0
---

# Skill: Proteção e recuperação de projetos

## Quando utilizar

Use antes de refatorações, alterações em vários arquivos, atualizações arriscadas ou quando a pessoa precisar recuperar uma versão anterior.

## Procedimento

1. Verifique se a pasta é um repositório Git e examine o estado atual antes de qualquer alteração.
2. Identifique arquivos modificados pelo usuário; nunca os sobrescreva silenciosamente.
3. Prefira uma branch separada para mudanças de desenvolvimento, quando permitido.
4. Consulte os comandos disponíveis com `gemini-code checkpoints --help` e `gemini-code backups --help` se houver dúvida sobre a sintaxe.
5. Quando apropriado, crie um checkpoint antes da edição:
   `gemini-code checkpoints create --label "antes da alteração"`.
6. Depois de mudanças, confira o diff e execute testes aplicáveis.
7. Para recuperação, liste checkpoints e explique o que será restaurado. Peça confirmação antes de executar restauração ou qualquer operação destrutiva.
8. Após restaurar, verifique o estado do Git e rode os testes pertinentes.

## Limites importantes

- Checkpoints e backups não substituem Git remoto nem cópia externa.
- Checkpoints podem ignorar arquivos e segredos conhecidos; não garantem capturar tudo.
- Não apague arquivos novos durante uma recuperação sem explicar e obter autorização.
- Não exponha tokens, chaves, arquivos .env ou dados privados em relatórios.
- Nunca diga que existe backup válido sem verificar sua presença.
